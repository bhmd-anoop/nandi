import crypto from 'node:crypto';
import {
  PaymentProvider,
  PaymentConfig,
  CreatePaymentOrderOptions,
  PaymentOrderResult,
  VerifyPaymentOptions,
  WebhookEventResult,
  IPaymentGateway
} from './types.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

/**
 * Mock / Sandbox Gateway for zero-setup local dev & unit tests
 */
export class MockPaymentGateway implements IPaymentGateway {
  readonly provider: PaymentProvider = 'mock';

  async createOrder(options: CreatePaymentOrderOptions): Promise<PaymentOrderResult> {
    const gatewayOrderId = `mock_ord_${crypto.randomBytes(8).toString('hex')}`;
    return {
      gatewayOrderId,
      amount: options.amount,
      currency: options.currency || 'INR',
      provider: 'mock',
      checkoutPayload: {
        order_id: gatewayOrderId,
        amount: options.amount,
        currency: options.currency || 'INR',
        mock: true
      }
    };
  }

  async verifyPayment(options: VerifyPaymentOptions): Promise<boolean> {
    // In mock mode, any signature ending in 'valid' or non-empty is accepted
    return options.gatewaySignature !== 'invalid_signature';
  }

  async parseWebhook(rawBody: string | Buffer): Promise<WebhookEventResult> {
    let json: any = {};
    try {
      json = typeof rawBody === 'string' ? JSON.parse(rawBody) : JSON.parse(rawBody.toString('utf-8'));
    } catch {}

    return {
      eventType: json.event === 'failed' ? 'payment.failed' : 'payment.success',
      orderId: json.order_id || 'mock_order_123',
      paymentId: json.payment_id || `mock_pay_${Date.now()}`,
      amount: json.amount || 100,
      rawPayload: json,
      verified: true
    };
  }
}

/**
 * Razorpay Integration (India & Global)
 * Zero external npm dependencies: uses native https + HMAC-SHA256
 */
export class RazorpayPaymentGateway implements IPaymentGateway {
  readonly provider: PaymentProvider = 'razorpay';
  private keyId: string;
  private keySecret: string;
  private webhookSecret?: string;

  constructor(config: PaymentConfig) {
    this.keyId = config.keyId || process.env.RAZORPAY_KEY_ID || '';
    this.keySecret = config.keySecret || process.env.RAZORPAY_KEY_SECRET || '';
    this.webhookSecret = config.webhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!this.keyId || !this.keySecret) {
      throw new NandiDiagnosticError({
        code: 'E_PAYMENT_CONFIG_MISSING',
        category: 'CONFIG',
        message: 'Razorpay requires keyId and keySecret.',
        why: 'Razorpay requires keyId and keySecret.',
        suggestion: 'Set [payments] key_id and key_secret in app.conf or environment variables.'
      });
    }
  }

  async createOrder(options: CreatePaymentOrderOptions): Promise<PaymentOrderResult> {
    // Razorpay amounts are in smallest currency unit (paise for INR / cents for USD)
    const amountInSubunits = Math.round(options.amount * 100);
    const authHeader = 'Basic ' + Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');

    const body = JSON.stringify({
      amount: amountInSubunits,
      currency: options.currency || 'INR',
      receipt: options.orderId || options.receipt || `rcpt_${Date.now()}`,
      notes: options.notes || {}
    });

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      },
      body
    });

    const data: any = await res.json();
    if (!res.ok) {
      throw new NandiDiagnosticError({
        code: 'E_RAZORPAY_ORDER_FAILED',
        category: 'BUSINESS_RULE',
        message: `Razorpay order creation failed: ${data.error?.description || res.statusText}`,
        why: `Razorpay order creation failed: ${data.error?.description || res.statusText}`,
        suggestion: 'Verify Razorpay API keys and currency options.'
      });
    }

    return {
      gatewayOrderId: data.id,
      amount: options.amount,
      currency: options.currency || 'INR',
      provider: 'razorpay',
      keyId: this.keyId,
      checkoutPayload: {
        key: this.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.id,
        name: options.customerName,
        prefill: {
          name: options.customerName,
          email: options.customerEmail,
          contact: options.customerPhone
        }
      }
    };
  }

  async verifyPayment(options: VerifyPaymentOptions): Promise<boolean> {
    if (!options.gatewayOrderId || !options.gatewayPaymentId || !options.gatewaySignature) {
      return false;
    }
    const text = `${options.gatewayOrderId}|${options.gatewayPaymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', this.keySecret)
      .update(text)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf-8');
    const actualBuf = Buffer.from(options.gatewaySignature, 'utf-8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  async parseWebhook(rawBody: string | Buffer, headers: Record<string, string>): Promise<WebhookEventResult> {
    const rawStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf-8');
    const signature = headers['x-razorpay-signature'] || '';

    let verified = false;
    if (this.webhookSecret && signature) {
      const expected = crypto.createHmac('sha256', this.webhookSecret).update(rawStr).digest('hex');
      try {
        verified = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
      } catch {
        verified = false;
      }
    }

    let json: any = {};
    try { json = JSON.parse(rawStr); } catch {}

    const event = json.event || '';
    const payment = json.payload?.payment?.entity;
    const order = json.payload?.order?.entity;

    let eventType: WebhookEventResult['eventType'] = 'unknown';
    if (event === 'order.paid' || event === 'payment.captured') {
      eventType = 'payment.success';
    } else if (event === 'payment.failed') {
      eventType = 'payment.failed';
    } else if (event === 'refund.processed') {
      eventType = 'refund.processed';
    }

    return {
      eventType,
      orderId: order?.id || payment?.order_id,
      paymentId: payment?.id,
      amount: payment?.amount ? payment.amount / 100 : undefined,
      rawPayload: json,
      verified
    };
  }
}

/**
 * Cashfree Payments Integration (Used in matri and ticketing)
 */
export class CashfreePaymentGateway implements IPaymentGateway {
  readonly provider: PaymentProvider = 'cashfree';
  private appId: string;
  private secretKey: string;
  private apiBase: string;

  constructor(config: PaymentConfig) {
    this.appId = config.keyId || process.env.CASHFREE_APP_ID || '';
    this.secretKey = config.keySecret || process.env.CASHFREE_SECRET_KEY || '';
    const isSandbox = config.environment !== 'production';
    this.apiBase = isSandbox
      ? 'https://sandbox.cashfree.com/pg'
      : 'https://api.cashfree.com/pg';
  }

  async createOrder(options: CreatePaymentOrderOptions): Promise<PaymentOrderResult> {
    const orderId = options.orderId || `cf_ord_${Date.now()}`;
    const res = await fetch(`${this.apiBase}/orders`, {
      method: 'POST',
      headers: {
        'x-client-id': this.appId,
        'x-client-secret': this.secretKey,
        'x-api-version': '2023-08-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: options.amount,
        order_currency: options.currency || 'INR',
        customer_details: {
          customer_id: options.customerPhone || options.customerEmail || `cust_${Date.now()}`,
          customer_name: options.customerName || 'Customer',
          customer_email: options.customerEmail || 'customer@example.com',
          customer_phone: options.customerPhone || '9999999999'
        },
        order_meta: {
          return_url: options.returnUrl
        }
      })
    });

    const data: any = await res.json();
    return {
      gatewayOrderId: data.order_id || orderId,
      amount: options.amount,
      currency: options.currency || 'INR',
      provider: 'cashfree',
      checkoutPayload: data
    };
  }

  async verifyPayment(options: VerifyPaymentOptions): Promise<boolean> {
    const res = await fetch(`${this.apiBase}/orders/${options.gatewayOrderId}`, {
      headers: {
        'x-client-id': this.appId,
        'x-client-secret': this.secretKey,
        'x-api-version': '2023-08-01'
      }
    });
    const data: any = await res.json();
    return data.order_status === 'PAID';
  }

  async parseWebhook(rawBody: string | Buffer, headers: Record<string, string> = {}): Promise<WebhookEventResult> {
    const rawStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf-8');
    const signature = headers['x-webhook-signature'] || '';
    const timestamp = headers['x-webhook-timestamp'] || '';

    let verified = false;
    if (this.secretKey && signature && timestamp) {
      const expected = crypto
        .createHmac('sha256', this.secretKey)
        .update(`${timestamp}${rawStr}`)
        .digest('base64');
      const expectedBuf = Buffer.from(expected, 'utf-8');
      const actualBuf = Buffer.from(signature, 'utf-8');
      if (expectedBuf.length === actualBuf.length) {
        verified = crypto.timingSafeEqual(expectedBuf, actualBuf);
      }
    }

    let json: any = {};
    try { json = JSON.parse(rawStr); } catch {}

    const status = json.data?.order?.order_status;
    return {
      eventType: status === 'PAID' ? 'payment.success' : 'payment.failed',
      orderId: json.data?.order?.order_id,
      paymentId: json.data?.payment?.cf_payment_id,
      amount: json.data?.order?.order_amount,
      rawPayload: json,
      verified
    };
  }
}

/**
 * Stripe Payments Integration (UK & Global e-commerce/ticketing)
 */
export class StripePaymentGateway implements IPaymentGateway {
  readonly provider: PaymentProvider = 'stripe';
  private secretKey: string;
  private webhookSecret?: string;

  constructor(config: PaymentConfig) {
    this.secretKey = config.keySecret || process.env.STRIPE_SECRET_KEY || '';
    this.webhookSecret = config.webhookSecret || process.env.STRIPE_WEBHOOK_SECRET;
  }

  async createOrder(options: CreatePaymentOrderOptions): Promise<PaymentOrderResult> {
    const amountInCents = Math.round(options.amount * 100);
    const params = new URLSearchParams({
      amount: amountInCents.toString(),
      currency: (options.currency || 'usd').toLowerCase()
    });

    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    const data: any = await res.json();
    return {
      gatewayOrderId: data.id,
      amount: options.amount,
      currency: options.currency || 'USD',
      provider: 'stripe',
      checkoutPayload: {
        client_secret: data.client_secret,
        id: data.id
      }
    };
  }

  async verifyPayment(options: VerifyPaymentOptions): Promise<boolean> {
    const res = await fetch(`https://api.stripe.com/v1/payment_intents/${options.gatewayOrderId}`, {
      headers: { 'Authorization': `Bearer ${this.secretKey}` }
    });
    const data: any = await res.json();
    return data.status === 'succeeded';
  }

  async parseWebhook(rawBody: string | Buffer, headers: Record<string, string> = {}): Promise<WebhookEventResult> {
    const rawStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf-8');
    const sigHeader = headers['stripe-signature'] || '';

    let verified = false;
    if (this.webhookSecret && sigHeader) {
      const parts = Object.fromEntries(
        sigHeader.split(',').map(kv => {
          const idx = kv.indexOf('=');
          return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ['', ''];
        })
      );
      if (parts.t && parts.v1) {
        const tsSeconds = parseInt(parts.t, 10);
        const nowSeconds = Math.floor(Date.now() / 1000);
        const withinTolerance = Number.isFinite(tsSeconds) && Math.abs(nowSeconds - tsSeconds) <= 300;
        if (withinTolerance) {
          const expected = crypto
            .createHmac('sha256', this.webhookSecret)
            .update(`${parts.t}.${rawStr}`)
            .digest('hex');
          const expectedBuf = Buffer.from(expected, 'utf-8');
          const actualBuf = Buffer.from(parts.v1, 'utf-8');
          if (expectedBuf.length === actualBuf.length) {
            verified = crypto.timingSafeEqual(expectedBuf, actualBuf);
          }
        }
      }
    }

    let json: any = {};
    try { json = JSON.parse(rawStr); } catch {}

    const type = json.type || '';
    const obj = json.data?.object;

    return {
      eventType: type === 'payment_intent.succeeded' ? 'payment.success' : 'unknown',
      orderId: obj?.id,
      paymentId: obj?.latest_charge,
      amount: obj?.amount ? obj.amount / 100 : undefined,
      rawPayload: json,
      verified
    };
  }
}

/**
 * Factory for creating configured payment gateway instance
 */
export function createPaymentGateway(config?: PaymentConfig): IPaymentGateway {
  const provider = config?.provider || 'mock';

  if (provider === 'mock' && process.env.NODE_ENV === 'production' && process.env.NANDI_ALLOW_MOCK_PAYMENTS !== 'true') {
    throw new NandiDiagnosticError({
      code: 'E_PAYMENT_MOCK_IN_PROD',
      category: 'SECURITY',
      message: 'Mock payment gateway is disabled in production',
      why: 'Using MockPaymentGateway in production would allow unverified payment approvals.',
      suggestion: 'Configure razorpay, cashfree, or stripe in [payments] before running in production.'
    });
  }

  switch (provider) {
    case 'razorpay':
      return new RazorpayPaymentGateway(config!);
    case 'cashfree':
      return new CashfreePaymentGateway(config!);
    case 'stripe':
      return new StripePaymentGateway(config!);
    case 'mock':
    default:
      return new MockPaymentGateway();
  }
}
