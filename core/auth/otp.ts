import crypto from 'node:crypto';
import { signJwt } from './token.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface OtpRecord {
  destination: string; // phone or email
  channel: 'sms' | 'email';
  codeHash: string;
  expiresAt: number; // timestamp ms
  attempts: number;
  lastSentAt: number;
}

export interface SendOtpOptions {
  destination: string;
  channel?: 'sms' | 'email';
  tenantId?: string;
  customMessage?: string;
}

export interface VerifyOtpOptions {
  destination: string;
  code: string;
  tenantId?: string;
  metadata?: Record<string, any>;
}

export interface OtpEngineOptions {
  jwtSecret?: string;
  ttlSeconds?: number;
  maxAttempts?: number;
  resendCooldownSeconds?: number;
  onSendSms?: (phone: string, text: string) => Promise<void>;
  onSendEmail?: (email: string, subject: string, body: string) => Promise<void>;
}

export class OtpAuthEngine {
  private store = new Map<string, OtpRecord>();
  private hourlyRequests = new Map<string, number[]>();
  private jwtSecret: string;
  private ttlSeconds: number;
  private maxAttempts: number;
  private maxPerHour: number;
  private resendCooldownSeconds: number;
  private onSendSms?: (phone: string, text: string) => Promise<void>;
  private onSendEmail?: (email: string, subject: string, body: string) => Promise<void>;

  constructor(options: OtpEngineOptions = {}) {
    const secret = options.jwtSecret || process.env.NANDI_JWT_SECRET;
    if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
      throw new NandiDiagnosticError({
        code: 'E_CONFIG_MISSING_SECRET',
        category: 'CONFIG',
        message: 'FATAL: NANDI_JWT_SECRET (min 32 chars) is mandatory for OtpAuthEngine in production',
        why: 'Fallback development secrets are insecure in production.',
        suggestion: 'Set NANDI_JWT_SECRET to at least 32 random characters.'
      });
    }
    this.jwtSecret = secret || 'nandi-customer-jwt-secret-key-32ch';
    this.ttlSeconds = options.ttlSeconds ?? 300; // 5 minutes
    this.maxAttempts = options.maxAttempts ?? 3;
    this.maxPerHour = 5;
    this.resendCooldownSeconds = options.resendCooldownSeconds ?? 60; // 60s cooldown
    this.onSendSms = options.onSendSms;
    this.onSendEmail = options.onSendEmail;
  }

  private normalizeDestination(raw: string): string {
    const trimmed = raw.trim();
    if (trimmed.includes('@')) {
      return trimmed.toLowerCase();
    }
    // Strip spaces, dashes, parentheses for phone numbers
    return trimmed.replace(/[\s\-().]/g, '');
  }

  private hashOtp(destination: string, code: string): string {
    return crypto.createHmac('sha256', this.jwtSecret).update(`${destination}:${code}`).digest('hex');
  }

  /**
   * Generates and sends a 6-digit numeric OTP to phone or email
   */
  async sendOtp(options: SendOtpOptions): Promise<{ destination: string; channel: string; cooldownSeconds: number; devCode?: string }> {
    const destination = this.normalizeDestination(options.destination || '');
    if (!destination) {
      throw new NandiDiagnosticError({
        code: 'E_OTP_INVALID_DESTINATION',
        category: 'VALIDATION',
        message: 'Phone number or email address is required for OTP login.',
        why: 'Phone number or email address is required for OTP login.',
        suggestion: 'Provide a valid 10-digit mobile number or email address.'
      });
    }

    const isEmail = destination.includes('@');
    const channel = options.channel || (isEmail ? 'email' : 'sms');
    const now = Date.now();

    // Enforce hourly limit (max 5 requests per hour per normalized destination)
    const oneHourAgo = now - 3600 * 1000;
    const recent = (this.hourlyRequests.get(destination) || []).filter(ts => ts > oneHourAgo);
    if (recent.length >= this.maxPerHour) {
      throw new NandiDiagnosticError({
        code: 'E_OTP_RATE_LIMIT',
        category: 'SECURITY',
        message: 'Hourly OTP request limit exceeded. Please try again later.',
        why: `Exceeded ${this.maxPerHour} OTP requests within 1 hour for this destination.`,
        suggestion: 'Wait up to 1 hour before requesting another OTP.'
      });
    }

    const existing = this.store.get(destination);
    if (existing) {
      const elapsed = Math.floor((now - existing.lastSentAt) / 1000);
      if (elapsed < this.resendCooldownSeconds) {
        const wait = this.resendCooldownSeconds - elapsed;
        throw new NandiDiagnosticError({
          code: 'E_OTP_COOLDOWN',
          category: 'SECURITY',
          message: `OTP was recently sent. Please wait ${wait}s before requesting a new OTP.`,
          why: `OTP was recently sent. Please wait ${wait}s before requesting a new OTP.`,
          suggestion: `Wait ${wait} seconds before retrying.`
        });
      }
    }

    recent.push(now);
    this.hourlyRequests.set(destination, recent);

    // Generate secure 6-digit OTP
    const code = crypto.randomInt(100000, 999999).toString();
    const codeHash = this.hashOtp(destination, code);
    const expiresAt = now + this.ttlSeconds * 1000;

    this.store.set(destination, {
      destination,
      channel,
      codeHash,
      expiresAt,
      attempts: 0,
      lastSentAt: now
    });

    const msg = options.customMessage || `Your verification code is ${code}. Valid for 5 minutes. Do not share this with anyone.`;

    if (channel === 'sms') {
      if (this.onSendSms) {
        await this.onSendSms(destination, msg);
      }
    } else {
      if (this.onSendEmail) {
        await this.onSendEmail(destination, 'Your Login Verification Code', msg);
      }
    }

    const isDev = process.env.NODE_ENV !== 'production';

    return {
      destination,
      channel,
      cooldownSeconds: this.resendCooldownSeconds,
      devCode: isDev ? code : undefined
    };
  }

  /**
   * Verifies OTP code, cleans up record, and returns a signed customer JWT
   */
  async verifyOtp(options: VerifyOtpOptions): Promise<{ success: boolean; token: string; user: any }> {
    const destination = this.normalizeDestination(options.destination || '');
    const code = options.code.trim();
    const record = this.store.get(destination);

    if (!record) {
      throw new NandiDiagnosticError({
        code: 'E_OTP_NOT_FOUND',
        category: 'SECURITY',
        message: 'No pending OTP verification found for this destination.',
        why: 'No pending OTP verification found for this destination.',
        suggestion: 'Request a new OTP code first.'
      });
    }

    const now = Date.now();
    if (now > record.expiresAt) {
      this.store.delete(destination);
      throw new NandiDiagnosticError({
        code: 'E_OTP_EXPIRED',
        category: 'SECURITY',
        message: 'This OTP verification code has expired.',
        why: 'This OTP verification code has expired.',
        suggestion: 'Please request a fresh OTP.'
      });
    }

    record.attempts++;
    if (record.attempts > this.maxAttempts) {
      this.store.delete(destination);
      throw new NandiDiagnosticError({
        code: 'E_OTP_MAX_ATTEMPTS',
        category: 'SECURITY',
        message: 'Maximum invalid OTP attempts exceeded. Code invalidated for security.',
        why: 'Maximum invalid OTP attempts exceeded. Code invalidated for security.',
        suggestion: 'Request a new OTP code.'
      });
    }

    const incomingHash = this.hashOtp(destination, code);
    if (!crypto.timingSafeEqual(Buffer.from(incomingHash, 'hex'), Buffer.from(record.codeHash, 'hex'))) {
      throw new NandiDiagnosticError({
        code: 'E_OTP_INVALID',
        category: 'SECURITY',
        message: 'The verification code entered is incorrect.',
        why: 'The verification code entered is incorrect.',
        suggestion: `Check the code and try again. (${this.maxAttempts - record.attempts} attempts remaining).`
      });
    }

    // Success: remove OTP so it cannot be reused
    this.store.delete(destination);

    const isEmail = destination.includes('@');
    const user = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      phone: isEmail ? undefined : destination,
      email: isEmail ? destination : undefined,
      role: 'customer',
      tenant_id: options.tenantId,
      metadata: options.metadata || {}
    };

    // Issue customer JWT valid for 30 days
    const token = signJwt(
      {
        sub: user.id,
        role: user.role,
        phone: user.phone,
        email: user.email,
        tenant_id: user.tenant_id
      },
      this.jwtSecret,
      30 * 24 * 3600 // 30 days
    );

    return {
      success: true,
      token,
      user
    };
  }

  /**
   * Helper to inspect active pending OTPs (internal/debug)
   */
  getPendingCount(): number {
    return this.store.size;
  }
}
