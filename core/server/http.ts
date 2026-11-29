import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DocumentSequenceEngine } from '../schema/sequence.js';
import { testEntity } from '../schema/sandbox.js';
import { EntityRegistry } from '../registry/entity.js';
import { compileEntity } from '../schema/compiler.js';
import { parseQueryParams } from './query-parser.js';
import { generateOpenApiSpec } from './openapi.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';
import { signJwt, verifyJwt } from '../auth/token.js';
import { hashPassword, verifyPassword } from '../auth/crypto.js';
import { RbacEngine, AuthUser } from '../auth/rbac.js';
import { RateLimiter } from '../auth/rate-limiter.js';
import { WorkflowEngine } from '../workflow/engine.js';
import type { IJobQueue } from '../jobs/types.js';
import { AuditTracker } from '../audit/tracker.js';
import { generateCsvTemplate, exportToCsv, importFromCsv } from '../data/csv.js';
import { PubSubHub, handleWebSocketUpgrade } from '../realtime/pubsub.js';
import { UniversalSearchEngine } from '../search/engine.js';
import { NotificationDispatcher } from '../notifications/dispatcher.js';
import { getFullAdminConsoleHtml } from '../ui/generator.js';
import { TenancyEngine } from '../tenancy/engine.js';
import { TenantDatabaseManager } from '../tenancy/db-manager.js';
import { I18nEngine } from '../i18n/engine.js';
import { IFileStorageAdapter, LocalFileStorageAdapter } from '../storage/files.js';
import { createDatabaseAdapter } from '../storage/factory.js';
import { saveConfig, loadConfig } from '../config/loader.js';
import { createSmsSender, SmsConfig, ISmsSender } from '../notifications/transports.js';
import { parseMultipartFormData } from './multipart.js';
import { PrintEngine } from '../print/engine.js';
import { ReportEngine } from '../reports/engine.js';
import { McpToolRegistry } from '../ai/mcp.js';
import { OtpAuthEngine } from '../auth/otp.js';
import { IPaymentGateway, createPaymentGateway } from '../payments/index.js';
import { generateCode128Svg, generateCode128DataUrl, generateQrCodeSvg, generateQrCodeDataUrl } from '../barcode/index.js';
import { metrics, HealthChecker } from '../observability/index.js';
import { getCache } from '../cache/index.js';
import { z } from 'zod';

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  role: string;
  roles?: string[];
  name?: string;
}

export interface ServerOptions {
  appName?: string;
  port?: number;
  host?: string;
  registry?: EntityRegistry;
  jobQueue?: IJobQueue;
  auditTracker?: AuditTracker;
  pubsub?: PubSubHub;
  searchEngine?: UniversalSearchEngine;
  notifications?: NotificationDispatcher;
  tenancy?: TenancyEngine;
  tenantDbManager?: TenantDatabaseManager;
  i18n?: I18nEngine;
  fileStorage?: IFileStorageAdapter;
  printEngine?: PrintEngine;
  reportEngine?: ReportEngine;
  mcpRegistry?: McpToolRegistry;
  otpEngine?: OtpAuthEngine;
  paymentGateway?: IPaymentGateway;
  mode?: 'api' | 'fullstack';
  jwtSecret?: string;
  apiKeys?: string[] | Set<string>;
  users?: UserAccount[];
}

/**
 * Creates the high-performance, zero-dependency NANDI HTTP server.
 * Handles Auto-CRUD REST endpoints, 5-Level RBAC, OpenAPI documentation, and Studio UI.
 */
export function createServer(options: ServerOptions = {}) {
  const mode = options.mode || 'fullstack';
  const registry = options.registry;
  const jobQueue = options.jobQueue;
  const auditTracker = options.auditTracker;
  const pubsub = options.pubsub;
  const searchEngine = options.searchEngine || (registry ? new UniversalSearchEngine(registry) : undefined);
  const notifications = options.notifications;
  const tenancy = options.tenancy;
  const tenantDbManager =
    options.tenantDbManager ||
    (tenancy?.mode === 'db_isolated' ? new TenantDatabaseManager(tenancy) : undefined);
  const i18n = options.i18n || new I18nEngine();
  const fileStorage = options.fileStorage || new LocalFileStorageAdapter();
  const printEngine = options.printEngine || new PrintEngine();
  const reportEngine = options.reportEngine || (registry && (registry as any).db ? new ReportEngine((registry as any).db, registry) : undefined);
  const mcpRegistry = options.mcpRegistry;
  let paymentGateway = options.paymentGateway || createPaymentGateway();
  let loadedConf: any = {};
  try {
    loadedConf = loadConfig();
  } catch {}

  const resolvedJwtSecret = options.jwtSecret || process.env.NANDI_JWT_SECRET || loadedConf?.auth?.jwt_secret;
  const weakSecrets = new Set([
    'replace-me',
    'change-this-secret-in-production',
    'your-super-secret-key-min-32-chars-long',
    'nandi-dev-secret-replace-in-production',
    'nandi-customer-jwt-secret-key-32ch'
  ]);
  if (process.env.NODE_ENV === 'production') {
    if (!resolvedJwtSecret || resolvedJwtSecret.length < 32 || weakSecrets.has(resolvedJwtSecret)) {
      throw new NandiDiagnosticError({
        category: 'CONFIG',
        code: 'E_CONFIG_MISSING_SECRET',
        message: 'FATAL: NANDI_JWT_SECRET (or [auth] jwt_secret, min 32 non-placeholder chars) is mandatory in production',
        why: 'Default, placeholder, or short secrets are insecure and vulnerable to administrative forgery in production.',
        suggestion: 'Generate a strong secret using: openssl rand -hex 32'
      });
    }
  }
  const jwtSecret = resolvedJwtSecret || 'nandi-dev-secret-replace-in-production';
  const processedWebhookPayments = new Set<string>();
  const otpEngine = options.otpEngine || new OtpAuthEngine({
    jwtSecret,
    onSendSms: async (phone, msg) => {
      if (notifications) {
        await notifications.send({ channel: 'sms', phoneTo: phone, message: msg });
      }
    },
    onSendEmail: async (email, subject, body) => {
      if (notifications) {
        await notifications.send({ channel: 'email', emailTo: email, emailSubject: subject, emailBody: body });
      }
    }
  });

  let wizardCompleted = false;
  let activeSmsConfig: SmsConfig = {
    provider: 'mock',
    sender_id: 'NANDI'
  };
  try {
    const loaded = loadConfig();
    if ((loaded as any)?.wizard?.completed === true) {
      wizardCompleted = true;
    }
    if (loaded.sms) {
      activeSmsConfig = { ...loaded.sms };
      if (notifications) {
        notifications.setSmsSender(createSmsSender(activeSmsConfig));
      }
    }
  } catch {}
  const apiKeys = options.apiKeys instanceof Set ? options.apiKeys : new Set(options.apiKeys || []);
  const usersMap = new Map<string, UserAccount>();

  if (options.users && options.users.length > 0) {
    for (const u of options.users) {
      usersMap.set(u.email.toLowerCase(), u);
    }
  } else {
    // Seed default accounts for 5-tier RBAC out-of-the-box
    const defaultAccounts: UserAccount[] = [
      {
        id: 'usr_admin',
        email: 'admin@nandi.local',
        passwordHash: hashPassword('admin123'),
        role: 'admin',
        roles: ['admin', 'System Manager'],
        name: 'System Administrator'
      },
      {
        id: 'usr_desk',
        email: 'desk@nandi.local',
        passwordHash: hashPassword('desk123'),
        role: 'desk_user',
        roles: ['desk_user', 'Desk User'],
        name: 'Desk Operator'
      },
      {
        id: 'usr_sec',
        email: 'security@nandi.local',
        passwordHash: hashPassword('security123'),
        role: 'security_officer',
        roles: ['security_officer', 'Security Officer'],
        name: 'Security Officer'
      },
      {
        id: 'usr_standard',
        email: 'user@nandi.local',
        passwordHash: hashPassword('user123'),
        role: 'user',
        roles: ['user'],
        name: 'Standard User'
      }
    ];
    for (const u of defaultAccounts) {
      usersMap.set(u.email.toLowerCase(), u);
    }
  }

  const rateLimiter = new RateLimiter(60, 60_000); // 60 req/min general
  const loginLimiter = new RateLimiter(5, 60_000);  // 5 login attempts/min

  const server = http.createServer(async (req, res) => {
    // 1. Universal CORS Configuration
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Expected-Version, X-Nandi-API-Key');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const host = req.headers.host || 'localhost';
    const url = new URL(req.url || '/', `http://${host}`);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    const requestStartTime = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - requestStartTime;
      metrics.recordHttpRequest(req.method || 'GET', pathname, res.statusCode, durationMs);
    });
    
    // Safe client IP extraction: only trust X-Forwarded-For if options.trustProxy is true
    const socketIp = req.socket.remoteAddress || '127.0.0.1';
    let clientIp = socketIp;
    if ((options as any).trustProxy && req.headers['x-forwarded-for']) {
      const fwd = req.headers['x-forwarded-for'];
      const raw = Array.isArray(fwd) ? fwd[0] : fwd;
      clientIp = raw.split(',')[0].trim();
    }

    // Helper: JSON response
    const sendJson = (statusCode: number, data: any) => {
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data, null, 2));
    };

    // Helper: Error response
    const sendError = (statusCode: number, err: any) => {
      if (err instanceof NandiDiagnosticError) {
        let code = statusCode;
        if (err.code === 'E_CONCURRENCY_CONFLICT') code = 409;
        else if (err.code === 'E_RECORD_NOT_FOUND') code = 404;
        else if (
          err.code === 'E_DOCUMENT_ALREADY_SUBMITTED' ||
          err.code === 'E_DOCUMENT_CANCELLED' ||
          err.code === 'E_CANNOT_DELETE_SUBMITTED_DOC' ||
          err.code === 'E_ALREADY_SUBMITTED' ||
          err.code === 'E_DOCUMENT_NOT_SUBMITTED' ||
          err.code === 'E_CANNOT_AMEND_UNCANCELLED_DOC' ||
          err.code === 'E_WORKFLOW_COMMENT_REQUIRED' ||
          err.code === 'E_WORKFLOW_INVALID_TRANSITION'
        ) {
          code = 422;
        } else if (err.category === 'PERMISSION') code = 403;
        else if (err.category === 'AUTH') code = 401;
        else if (err.category === 'SECURITY') code = 400;
        else if (err.category === 'BUSINESS_RULE') code = 422;
        else if (err.category === 'VALIDATION' || err.category === 'SCHEMA') code = 400;

        return sendJson(code, {
          status: 'error',
          ...err.toJSON()
        });
      }
      if (err instanceof z.ZodError) {
        return sendJson(400, {
          status: 'error',
          code: 'E_VALIDATION_ERROR',
          message: 'Payload validation failed',
          details: err.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
            code: i.code
          }))
        });
      }
      return sendJson(statusCode, {
        status: 'error',
        message: err.message || 'Internal Server Error'
      });
    };

    // Helper: Read JSON request body
    const readBody = (): Promise<any> => {
      return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          if (!body.trim()) return resolve({});
          try {
            resolve(JSON.parse(body));
          } catch (e: any) {
            reject(new Error(`Invalid JSON body: ${e.message}`));
          }
        });
        req.on('error', reject);
      });
    };

    // Helper: Read raw text request body (e.g. for CSV imports)
    const readTextBody = (): Promise<string> => {
      return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => resolve(body));
        req.on('error', reject);
      });
    };

    // Helper: Read raw binary buffer request body (e.g. for multipart file uploads)
    const readRawBufferBody = (): Promise<Buffer> => {
      return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
      });
    };

    // Helper: Send CSV response with headers
    const sendCsv = (statusCode: number, csvContent: string, filename = 'export.csv') => {
      res.writeHead(statusCode, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`
      });
      res.end(csvContent);
    };

    // Helper: Authenticate caller from Authorization header or X-Nandi-API-Key
    const resolveCaller = (): AuthUser | undefined => {
      // 1. API Key Check
      const apiKey = (req.headers['x-nandi-api-key'] as string) || (req.headers['x-api-key'] as string);
      if (apiKey && apiKeys.has(apiKey)) {
        return {
          id: `apikey_${apiKey.slice(-6)}`,
          role: 'admin',
          email: 'api-service@nandi.local'
        };
      }

      // 2. Bearer Token Check
      const authHeader = req.headers['authorization'];
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        try {
          const decoded = verifyJwt(token, jwtSecret);
          return {
            ...decoded,
            id: decoded.sub || decoded.id,
            role: decoded.role,
            roles: decoded.roles,
            email: decoded.email,
            tenant_id: decoded.tenant_id || decoded.tid
          };
        } catch {
          return undefined;
        }
      }

      return undefined;
    };

    const requireAdmin = (): AuthUser | null => {
      const caller = resolveCaller();
      if (!caller) {
        sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required' });
        return null;
      }
      const isAdmin = caller.role === 'admin' || (Array.isArray(caller.roles) && caller.roles.includes('admin'));
      if (!isAdmin) {
        sendJson(403, { status: 'error', code: 'E_FORBIDDEN', message: 'Administrator privileges required' });
        return null;
      }
      return caller;
    };

    try {
      // -----------------------------------------------------------
      // System & Diagnostic Endpoints
      // -----------------------------------------------------------

      // Health Check
      if (req.method === 'GET' && pathname === '/api/v1/health') {
        return sendJson(200, {
          status: 'ok',
          uptime: process.uptime(),
          memory: process.memoryUsage(),
          timestamp: new Date().toISOString()
        });
      }

      // Kubernetes Liveness Probe
      if (req.method === 'GET' && pathname === '/healthz') {
        const checker = new HealthChecker(registry?.adapter as any);
        return sendJson(200, checker.getLivenessReport());
      }

      // Kubernetes Readiness Probe
      if (req.method === 'GET' && pathname === '/readyz') {
        const adapter = registry?.adapter;
        if (!adapter) return sendJson(503, { status: 'error', message: 'Database adapter not initialized' });
        const checker = new HealthChecker(adapter);
        const { isReady, report } = await checker.getReadinessReport(adapter);
        return sendJson(isReady ? 200 : 503, report);
      }

      // Prometheus Metrics Scraping Endpoint
      if (req.method === 'GET' && pathname === '/metrics') {
        const prometheusBody = metrics.toPrometheusText();
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        return res.end(prometheusBody);
      }

      // Cache Management: GET /api/v1/system/cache/stats
      if (req.method === 'GET' && pathname === '/api/v1/system/cache/stats') {
        if (!requireAdmin()) return;
        return sendJson(200, {
          status: 'success',
          cache: getCache().stats()
        });
      }

      // Cache Management: POST /api/v1/system/cache/clear
      if (req.method === 'POST' && pathname === '/api/v1/system/cache/clear') {
        if (!requireAdmin()) return;
        const body = await readBody();
        const pattern = body?.pattern;
        let deleted = 0;
        if (pattern) {
          deleted = await getCache().delPattern(pattern);
        } else {
          await getCache().clear();
        }
        return sendJson(200, {
          status: 'success',
          message: pattern ? `Cache pattern "${pattern}" evicted (${deleted} keys)` : 'Entire cache cleared successfully',
          stats: getCache().stats()
        });
      }

      // Audit Cryptographic Integrity Verification: GET /api/v1/system/audit/verify
      if (req.method === 'GET' && pathname === '/api/v1/system/audit/verify') {
        if (!requireAdmin()) return;
        const tenantIdParam = url.searchParams.get('tenant_id') || undefined;
        let adapter = registry?.adapter;
        if (tenantIdParam && tenancy?.mode === 'db_isolated' && tenantDbManager && registry) {
          const tenantRes = await tenantDbManager.getTenantResources({ tenantId: tenantIdParam }, registry);
          adapter = tenantRes.adapter;
        }
        if (!adapter) return sendJson(503, { status: 'error', message: 'Database adapter not initialized' });
        const entity = url.searchParams.get('entity') || undefined;
        const recordId = url.searchParams.get('record_id') || undefined;
        const audit = new AuditTracker(adapter);
        const result = await audit.verifyIntegrity(entity, recordId);
        return sendJson(result.verified ? 200 : 409, {
          status: result.verified ? 'valid' : 'tampered',
          ...result
        });
      }

      // Multi-Tenancy Management: GET/POST /api/v1/system/tenants
      if (pathname === '/api/v1/system/tenants' && req.method === 'GET') {
        if (!requireAdmin()) return;
        return sendJson(200, {
          status: 'success',
          enabled: Boolean(tenancy),
          mode: tenancy?.mode || 'disabled',
          tenants: tenancy?.listTenants() || [],
          activePools: tenantDbManager?.getActiveTenantIds() || []
        });
      }

      if (pathname === '/api/v1/system/tenants' && req.method === 'POST') {
        if (!requireAdmin()) return;
        if (!tenancy) {
          return sendJson(400, {
            status: 'error',
            code: 'E_TENANCY_DISABLED',
            message: 'Multi-tenancy is not enabled on this server.'
          });
        }
        const body = await readBody();
        if (!body.id || !body.name) {
          return sendJson(400, {
            status: 'error',
            code: 'E_VALIDATION_ERROR',
            message: 'Tenant "id" and "name" are required.'
          });
        }
        tenancy.registerTenant({
          id: String(body.id).trim(),
          name: String(body.name).trim(),
          dbUrl: body.dbUrl ? String(body.dbUrl).trim() : undefined,
          domain: body.domain ? String(body.domain).trim() : undefined,
          locale: body.locale,
          currency: body.currency,
          timezone: body.timezone
        });
        if (tenancy.mode === 'db_isolated' && tenantDbManager && registry) {
          const ctx = tenancy.resolveTenant({ headers: { 'x-tenant-id': String(body.id).trim() } } as any);
          if (ctx) {
            await tenantDbManager.getTenantResources(ctx, registry);
          }
        }
        return sendJson(201, {
          status: 'success',
          mode: tenancy.mode,
          tenant: tenancy.getTenant(String(body.id).trim())
        });
      }

      // OpenAPI 3.0 Documentation Specification
      if (req.method === 'GET' && pathname === '/api/v1/openapi.json') {
        const entities = registry ? registry.getAllEntities() : [];
        const openApiDoc = generateOpenApiSpec(entities);
        return sendJson(200, openApiDoc);
      }

      // GET /api/v1/system/i18n/:locale
      if (req.method === 'GET' && pathname.startsWith('/api/v1/system/i18n')) {
        const locale = pathname.slice('/api/v1/system/i18n'.length).replace(/^\/+/, '') || 'en';
        const dict = i18n.getDictionary(locale);
        return sendJson(200, {
          status: 'success',
          locale,
          isRTL: i18n.isRTL(locale),
          dictionary: dict
        });
      }

      // -----------------------------------------------------------
      // Database Management Routes: /api/v1/system/database[/test|/switch]
      // -----------------------------------------------------------

      // 1. GET /api/v1/system/database (Get Active Database Details)
      if (req.method === 'GET' && pathname === '/api/v1/system/database') {
        if (!requireAdmin()) return;
        const activeAdapter = registry ? registry.adapter : null;
        let dialect = 'sqlite';
        if (activeAdapter) {
          const className = activeAdapter.constructor.name;
          if (className.includes('Postgres')) dialect = 'postgres';
          else if (className.includes('MySQL')) dialect = 'mysql';
          else dialect = 'sqlite';
        }

        return sendJson(200, {
          status: 'success',
          dialect,
          connected: true,
          entitiesCount: registry ? registry.getAllEntities().length : 0,
          wal_mode: dialect === 'sqlite'
        });
      }

      // 2. POST /api/v1/system/database/test (Test Connection & Measure Latency)
      if (req.method === 'POST' && pathname === '/api/v1/system/database/test') {
        if (wizardCompleted && !requireAdmin()) return;
        const body = await readBody();
        const url = (body.url || '').trim();
        if (!url) {
          return sendJson(400, {
            status: 'error',
            code: 'E_MISSING_URL',
            message: 'Database connection URL is required'
          });
        }

        const t0 = Date.now();
        try {
          const testAdapter = await createDatabaseAdapter(url);
          let pingRes: any;
          if (url.startsWith('postgres') || url.startsWith('mysql')) {
            pingRes = await testAdapter.query('SELECT 1 as ping;');
          } else {
            pingRes = testAdapter.query('SELECT 1 as ping;');
          }
          const latency = Date.now() - t0;
          let dialect = 'sqlite';
          if (url.startsWith('postgres')) dialect = 'postgres';
          else if (url.startsWith('mysql')) dialect = 'mysql';

          return sendJson(200, {
            status: 'success',
            dialect,
            latencyMs: latency,
            message: `Connection successful! ${dialect.toUpperCase()} database responded in ${latency}ms.`
          });
        } catch (err: any) {
          return sendJson(400, {
            status: 'error',
            code: err.code || 'E_CONNECTION_FAILED',
            message: err.message || 'Failed to connect to database',
            suggestion: err.suggestion || 'Verify host, port, credentials, and network firewall.'
          });
        }
      }

      // 3. POST /api/v1/system/database/switch (Hot-Swap Active Database & Migrate Data)
      if (req.method === 'POST' && pathname === '/api/v1/system/database/switch') {
        if (!requireAdmin()) return;
        const body = await readBody();
        const url = (body.url || '').trim();
        const migrateData = body.migrateData !== false;

        if (!url) {
          return sendJson(400, {
            status: 'error',
            code: 'E_MISSING_URL',
            message: 'Database connection URL is required'
          });
        }

        try {
          const newAdapter = await createDatabaseAdapter(url);
          let dialect = 'sqlite';
          if (url.startsWith('postgres')) dialect = 'postgres';
          else if (url.startsWith('mysql')) dialect = 'mysql';

          if (registry) {
            // Sync all entity tables in the new database
            for (const compiled of registry.getAllEntities()) {
              await newAdapter.syncTable(compiled);
            }

            // Optionally migrate all existing data
            let totalRecordsMigrated = 0;
            if (migrateData) {
              for (const compiled of registry.getAllEntities()) {
                const existingRows = registry.adapter.findMany(compiled, { limit: 10000, includeDeleted: true });
                if (existingRows && existingRows.length > 0) {
                  await newAdapter.bulkSave(compiled, existingRows, { mode: 'atomic', onConflict: 'ignore' });
                  totalRecordsMigrated += existingRows.length;
                }
              }
            }

            // Hot-swap runtime adapter across all repositories
            registry.setAdapter(newAdapter);

            // Persist new URL to config/app.conf
            try {
              saveConfig({ database: { url } });
            } catch (e) {}

            return sendJson(200, {
              status: 'success',
              dialect,
              message: `Active database successfully switched to ${dialect.toUpperCase()}! ${migrateData ? `Migrated ${totalRecordsMigrated} records across all tables.` : ''}`
            });
          } else {
            return sendJson(400, {
              status: 'error',
              message: 'No active entity registry to migrate'
            });
          }
        } catch (err: any) {
          return sendJson(500, {
            status: 'error',
            code: err.code || 'E_SWITCH_FAILED',
            message: `Failed to switch database: ${err.message}`,
            suggestion: err.suggestion || 'Ensure database driver is installed and target database is accessible.'
          });
        }
      }

      // -----------------------------------------------------------
      // SMS & OTP Service Management: /api/v1/system/sms[/test|/switch]
      // -----------------------------------------------------------
      if (req.method === 'GET' && pathname === '/api/v1/system/sms') {
        if (!requireAdmin()) return;
        const mask = (s?: string) => (s && s.length > 6 ? `${s.slice(0, 3)}***${s.slice(-3)}` : (s ? '***' : undefined));
        return sendJson(200, {
          status: 'success',
          provider: activeSmsConfig.provider,
          sender_id: activeSmsConfig.sender_id,
          template_id: activeSmsConfig.template_id,
          auth_key_masked: mask(activeSmsConfig.auth_key),
          account_sid_masked: mask(activeSmsConfig.account_sid),
          from_number: activeSmsConfig.from_number,
          configured: activeSmsConfig.provider === 'mock' || !!(activeSmsConfig.auth_key || activeSmsConfig.account_sid)
        });
      }

      if (req.method === 'POST' && pathname === '/api/v1/system/sms/test') {
        if (!requireAdmin()) return;
        const body = await readBody();
        const testPhone = (body.phone || body.destination || '').trim();
        if (!testPhone) {
          return sendJson(400, {
            status: 'error',
            code: 'E_MISSING_PHONE',
            message: 'Phone number is required for SMS delivery test'
          });
        }

        const tempConfig: SmsConfig = {
          provider: body.provider || activeSmsConfig.provider,
          auth_key: body.auth_key || activeSmsConfig.auth_key,
          sender_id: body.sender_id || activeSmsConfig.sender_id,
          template_id: body.template_id || activeSmsConfig.template_id,
          account_sid: body.account_sid || activeSmsConfig.account_sid,
          auth_token: body.auth_token || activeSmsConfig.auth_token,
          from_number: body.from_number || activeSmsConfig.from_number
        };

        const t0 = Date.now();
        try {
          const testSender = createSmsSender(tempConfig);
          const msg = body.message || `[NANDI Test] Verification test message sent at ${new Date().toLocaleTimeString()}`;
          await testSender.sendSms(testPhone, msg);
          const latency = Date.now() - t0;

          return sendJson(200, {
            status: 'success',
            provider: tempConfig.provider,
            latencyMs: latency,
            message: `Test SMS sent successfully to ${testPhone} via ${tempConfig.provider.toUpperCase()} in ${latency}ms!`
          });
        } catch (err: any) {
          return sendJson(400, {
            status: 'error',
            code: 'E_SMS_TEST_FAILED',
            message: `SMS delivery failed: ${err.message}`,
            suggestion: 'Check API credentials, sender ID approval (DLT for MSG91), and phone format.'
          });
        }
      }

      if (req.method === 'POST' && pathname === '/api/v1/system/sms/switch') {
        if (!requireAdmin()) return;
        const body = await readBody();
        const newProvider = body.provider;
        if (!newProvider || !['mock', 'msg91', 'twilio', 'fast2sms'].includes(newProvider)) {
          return sendJson(400, {
            status: 'error',
            code: 'E_INVALID_PROVIDER',
            message: 'Provider must be "mock", "msg91", "twilio", or "fast2sms"'
          });
        }

        const newSmsConfig: SmsConfig = {
          provider: newProvider,
          auth_key: body.auth_key !== undefined ? body.auth_key : activeSmsConfig.auth_key,
          sender_id: body.sender_id !== undefined ? body.sender_id : activeSmsConfig.sender_id,
          template_id: body.template_id !== undefined ? body.template_id : activeSmsConfig.template_id,
          account_sid: body.account_sid !== undefined ? body.account_sid : activeSmsConfig.account_sid,
          auth_token: body.auth_token !== undefined ? body.auth_token : activeSmsConfig.auth_token,
          from_number: body.from_number !== undefined ? body.from_number : activeSmsConfig.from_number
        };

        const newSender = createSmsSender(newSmsConfig);
        if (notifications) {
          notifications.setSmsSender(newSender);
        }
        activeSmsConfig = newSmsConfig;

        // Persist to config/app.conf
        try {
          saveConfig({ sms: newSmsConfig as any });
        } catch (e) {}

        return sendJson(200, {
          status: 'success',
          provider: newProvider,
          message: `SMS provider successfully switched to ${newProvider.toUpperCase()}!`
        });
      }

      // -----------------------------------------------------------
      // Guided Setup Wizard API
      // -----------------------------------------------------------
      if (req.method === 'POST' && pathname === '/api/v1/system/wizard/complete') {
        if (wizardCompleted) {
          return sendJson(403, {
            status: 'error',
            code: 'E_WIZARD_LOCKED',
            message: 'Setup wizard is locked after initial configuration.'
          });
        }
        const remoteAddr = req.socket?.remoteAddress || '';
        const isLoopback = remoteAddr === '127.0.0.1' || remoteAddr === '::1' || remoteAddr === '::ffff:127.0.0.1';
        const setupToken = process.env.NANDI_SETUP_TOKEN;
        const providedSetupToken = req.headers['x-setup-token'];
        if (!isLoopback && (!setupToken || providedSetupToken !== setupToken)) {
          return sendJson(403, {
            status: 'error',
            code: 'E_WIZARD_LOCAL_ONLY',
            message: 'Initial setup wizard is restricted to localhost unless NANDI_SETUP_TOKEN is provided.'
          });
        }
        const body = await readBody();
        const confUpdate: Record<string, any> = {};

        if (body.app) confUpdate.app = body.app;
        if (body.i18n) confUpdate.i18n = body.i18n;
        if (body.database?.url) confUpdate.database = { url: body.database.url };
        if (body.plugins) confUpdate.plugins = { enabled: body.plugins };
        if (body.sms) confUpdate.sms = body.sms;
        if (body.payments) confUpdate.payments = body.payments;

        // 1. Hot-swap database if url provided and changed
        if (body.database?.url && registry) {
          try {
            const newAdapter = await createDatabaseAdapter(body.database.url);
            for (const compiled of registry.getAllEntities()) {
              await newAdapter.syncTable(compiled);
            }
            registry.setAdapter(newAdapter);
          } catch (e: any) {
            return sendJson(400, {
              status: 'error',
              code: 'E_DB_HOTSWAP_FAILED',
              message: `Database connection failed: ${e.message}`
            });
          }
        }

        // 2. Hot-swap SMS sender if provided
        if (body.sms && notifications) {
          const newSmsSender = createSmsSender(body.sms);
          notifications.setSmsSender(newSmsSender);
          activeSmsConfig = { ...body.sms };
        }

        // 3. Hot-swap Payments gateway if provided
        if (body.payments) {
          paymentGateway = createPaymentGateway(body.payments);
        }

        // 4. Configure Super Admin Credentials if provided
        if (body.admin?.email && body.admin?.password) {
          const adminEmail = body.admin.email.toLowerCase().trim();
          const adminPass = body.admin.password;
          const adminName = body.admin.name || 'Super Admin';
          const newAdmin: UserAccount = {
            id: 'usr_admin',
            email: adminEmail,
            name: adminName,
            passwordHash: hashPassword(adminPass),
            role: 'admin',
            roles: ['admin', 'manager', 'user']
          };
          usersMap.set(adminEmail, newAdmin);
        }

        // 5. Persist all settings to config/app.conf and lock wizard
        wizardCompleted = true;
        confUpdate.wizard = { completed: true };
        try {
          saveConfig(confUpdate as any);
        } catch (e) {}

        return sendJson(200, {
          status: 'success',
          message: 'NANDI Project setup completed successfully! Infrastructure and settings are active.'
        });
      }

      // POST /api/v1/system/test-entity (n8n-style Dry Run Sandbox)
      if (req.method === 'POST' && pathname === '/api/v1/system/test-entity') {
        const isProd = process.env.NODE_ENV === 'production';
        const allowDevSandbox = process.env.NANDI_ALLOW_DEV_SANDBOX === 'true';
        const adminSecret = process.env.NANDI_ADMIN_SECRET;
        const authHeader = req.headers['authorization'];

        if (isProd && !allowDevSandbox) {
          if (!adminSecret || authHeader !== `Bearer ${adminSecret}`) {
            return sendJson(403, {
              status: 'error',
              code: 'E_SANDBOX_RESTRICTED',
              message: 'Forbidden: Dry-run schema testing endpoint is disabled in production.'
            });
          }
        }

        const input = await readBody();
        const report = await testEntity({
          spec: input.spec,
          sampleRecord: input.sampleRecord,
          filePath: input.filePath || 'studio/draft-entity.json'
        });
        return sendJson(200, report);
      }

      // POST /api/v1/system/create-entity (Visual Schema Builder from Studio UI)
      if (req.method === 'POST' && pathname === '/api/v1/system/create-entity') {
        if (!requireAdmin()) return;
        try {
          const body = await readBody();
          const spec = body.spec || body;
          if (!spec || !spec.entity || !spec.fields) {
            return sendJson(400, {
              status: 'error',
              code: 'E_INVALID_SPEC',
              message: 'Invalid entity specification: "entity" and "fields" are required'
            });
          }

          const { compileEntity } = await import('../schema/compiler.js');
          const compiled = compileEntity(spec);

          if (registry) {
            const dbAdapter = (registry as any).db;
            if (dbAdapter) {
              await dbAdapter.syncTable(compiled);
            }
            registry.register(compiled);
          }

          // Save spec to modules/ or entities/
          const modName = (spec.module || 'custom').toLowerCase();
          const entName = spec.entity.toLowerCase();
          const targetDir = path.resolve(process.cwd(), 'modules', modName, 'entities');
          if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
          }
          fs.writeFileSync(path.join(targetDir, `${entName}.json`), JSON.stringify(spec, null, 2), 'utf8');

          if (pubsub) {
            pubsub.publish(`entity:${compiled.spec.entity}`, 'entity:created', {
              entity: compiled.spec.entity,
              module: compiled.spec.module
            });
          }

          return sendJson(201, {
            status: 'success',
            message: `Entity "${spec.entity}" successfully created, synced, and registered.`,
            entity: compiled.spec
          });
        } catch (err: any) {
          return sendError(400, err);
        }
      }

      // GET /api/v1/system/backup (Backup Database from Studio UI)
      if (req.method === 'GET' && pathname === '/api/v1/system/backup') {
        if (!requireAdmin()) return;
        try {
          const dbAdapter = (registry as any)?.db;
          if (!dbAdapter) {
            return sendJson(501, { status: 'error', message: 'Database adapter not accessible for backup' });
          }
          const { backupDatabase } = await import('../cli/commands.js');
          const scratchDir = path.resolve('./scratch');
          if (!fs.existsSync(scratchDir)) fs.mkdirSync(scratchDir, { recursive: true });
          const tempPath = path.join(scratchDir, `backup_${Date.now()}.json`);
          await backupDatabase(dbAdapter, tempPath);
          const content = fs.readFileSync(tempPath, 'utf8');
          fs.unlinkSync(tempPath);

          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="nandi_backup_${Date.now()}.json"`
          });
          return res.end(content);
        } catch (err: any) {
          return sendError(500, err);
        }
      }

      // POST /api/v1/system/restore (Restore Database from Studio UI)
      if (req.method === 'POST' && pathname === '/api/v1/system/restore') {
        if (!requireAdmin()) return;
        try {
          const dbAdapter = (registry as any)?.db;
          if (!dbAdapter) {
            return sendJson(501, { status: 'error', message: 'Database adapter not accessible for restore' });
          }
          const body = await readBody();
          const scratchDir = path.resolve('./scratch');
          if (!fs.existsSync(scratchDir)) fs.mkdirSync(scratchDir, { recursive: true });
          const tempPath = path.join(scratchDir, `restore_${Date.now()}.json`);
          fs.writeFileSync(tempPath, JSON.stringify(body, null, 2), 'utf8');
          const { restoreDatabase } = await import('../cli/commands.js');
          const result = await restoreDatabase(dbAdapter, tempPath);
          fs.unlinkSync(tempPath);
          return sendJson(200, {
            status: 'success',
            message: 'Database restored successfully',
            ...result
          });
        } catch (err: any) {
          return sendError(400, err);
        }
      }

      // -----------------------------------------------------------
      // Authentication Routes: /api/v1/auth/login, /refresh, /me
      // -----------------------------------------------------------

      // Login
      if (req.method === 'POST' && pathname === '/api/v1/auth/login') {
        // Rate limit check
        const rate = loginLimiter.check(`login:${clientIp}`, 5, 60_000);
        if (!rate.allowed) {
          return sendJson(429, {
            status: 'error',
            code: 'E_RATE_LIMIT_EXCEEDED',
            message: `Too many login attempts. Please wait ${Math.ceil(rate.resetMs / 1000)} seconds before trying again.`
          });
        }

        const credentials = await readBody();
        const email = (credentials.email || credentials.username || '').toLowerCase().trim();
        const password = credentials.password || '';

        const user = usersMap.get(email);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          return sendJson(401, {
            status: 'error',
            code: 'E_AUTH_INVALID_CREDENTIALS',
            message: 'Invalid email or password.'
          });
        }

        // Reset rate limiter on successful login
        loginLimiter.reset(`login:${clientIp}`);

        const accessToken = signJwt(
          { sub: user.id, role: user.role, roles: user.roles, email: user.email },
          jwtSecret,
          900 // 15 min
        );

        const refreshToken = signJwt(
          { sub: user.id, role: user.role, email: user.email, type: 'refresh' },
          jwtSecret,
          7 * 86400 // 7 days
        );

        return sendJson(200, {
          status: 'success',
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: 'Bearer',
          expires_in: 900,
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
            name: user.name
          }
        });
      }

      // Refresh Token
      if (req.method === 'POST' && pathname === '/api/v1/auth/refresh') {
        const body = await readBody();
        const refreshToken = body.refresh_token;

        try {
          const decoded = verifyJwt(refreshToken, jwtSecret);
          if (decoded.type !== 'refresh') {
            throw new NandiDiagnosticError({
              category: 'PERMISSION',
              code: 'E_AUTH_INVALID_TOKEN_TYPE',
              message: 'Provided token is not a valid refresh token',
              why: 'Only tokens issued with type: "refresh" may be exchanged at the refresh endpoint.',
              suggestion: 'Provide a valid refresh_token received during login.'
            });
          }
          const newAccessToken = signJwt(
            { sub: decoded.sub, role: decoded.role, email: decoded.email },
            jwtSecret,
            900
          );
          return sendJson(200, {
            status: 'success',
            access_token: newAccessToken,
            token_type: 'Bearer',
            expires_in: 900
          });
        } catch (err: any) {
          return sendError(401, err);
        }
      }

      // Me (Whoami)
      if (req.method === 'GET' && pathname === '/api/v1/auth/me') {
        const caller = resolveCaller();
        if (!caller) {
          return sendJson(401, {
            status: 'error',
            code: 'E_UNAUTHORIZED',
            message: 'Authentication required'
          });
        }
        return sendJson(200, {
          status: 'success',
          user: caller
        });
      }

      // Register New User (or Add User from Studio)
      if (req.method === 'POST' && pathname === '/api/v1/auth/register') {
        const allowSelfRegistration = loadedConf?.auth?.allow_registration === true;
        const caller = resolveCaller();
        const callerIsAdmin = RbacEngine.isAdmin(caller);

        if (!allowSelfRegistration && !requireAdmin()) return;

        const body = await readBody();
        const email = (body.email || '').toLowerCase().trim();
        const password = body.password || '';
        const name = body.name || email.split('@')[0];
        const requestedRole = body.role || 'user';

        if (!callerIsAdmin && requestedRole !== 'user') {
          return sendJson(403, {
            status: 'error',
            code: 'E_FORBIDDEN',
            message: 'Administrator privileges required to assign non-default roles.'
          });
        }

        const role = callerIsAdmin ? requestedRole : 'user';

        if (!email || !password) {
          return sendJson(400, {
            status: 'error',
            code: 'E_VALIDATION_ERROR',
            message: 'Email and password are required.'
          });
        }

        if (usersMap.has(email)) {
          return sendJson(409, {
            status: 'error',
            code: 'E_USER_EXISTS',
            message: `User with email "${email}" already exists.`
          });
        }

        const newUser: UserAccount = {
          id: 'usr_' + Date.now(),
          email,
          passwordHash: hashPassword(password),
          role,
          roles: [role],
          name
        };

        usersMap.set(email, newUser);

        return sendJson(201, {
          status: 'success',
          message: 'User created successfully',
          user: {
            id: newUser.id,
            email: newUser.email,
            name: newUser.name,
            role: newUser.role,
            roles: newUser.roles
          }
        });
      }

      // List Users (for 5-Tier RBAC Management)
      if (req.method === 'GET' && pathname === '/api/v1/auth/users') {
        if (!requireAdmin()) return;
        const usersList = Array.from(usersMap.values()).map(u => ({
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role,
          roles: u.roles || [u.role]
        }));

        return sendJson(200, {
          status: 'success',
          users: usersList,
          total: usersList.length
        });
      }

      // -----------------------------------------------------------
      // Customer / End-User Phone & Email OTP Authentication
      // -----------------------------------------------------------
      if (req.method === 'POST' && pathname === '/api/v1/auth/otp/send') {
        try {
          const body = await readBody();
          const destination = (body.destination || body.phone || body.email || '').trim();
          const rate = loginLimiter.check(`otp_send:${clientIp}:${destination}`, 10, 60_000);
          if (!rate.allowed) {
            return sendJson(429, {
              status: 'error',
              code: 'E_RATE_LIMIT_EXCEEDED',
              message: `Too many OTP requests. Please wait ${Math.ceil(rate.resetMs / 1000)} seconds before trying again.`
            });
          }

          const res = await otpEngine.sendOtp({
            destination,
            channel: body.channel,
            tenantId: body.tenant_id,
            customMessage: body.message
          });

          return sendJson(200, {
            status: 'success',
            message: `OTP sent successfully to ${destination} via ${res.channel.toUpperCase()}`,
            ...res
          });
        } catch (err: any) {
          return sendError(400, err);
        }
      }

      if (req.method === 'POST' && pathname === '/api/v1/auth/otp/verify') {
        try {
          const body = await readBody();
          const destination = (body.destination || body.phone || body.email || '').trim();
          const code = (body.code || '').trim();

          const rate = loginLimiter.check(`otp_verify:${clientIp}:${destination}`, 5, 60_000);
          if (!rate.allowed) {
            return sendJson(429, {
              status: 'error',
              code: 'E_RATE_LIMIT_EXCEEDED',
              message: `Too many invalid attempts. Please wait ${Math.ceil(rate.resetMs / 1000)} seconds.`
            });
          }

          const res = await otpEngine.verifyOtp({
            destination,
            code,
            tenantId: body.tenant_id,
            metadata: body.metadata
          });

          return sendJson(200, {
            status: 'success',
            message: 'Verification successful',
            token: res.token,
            user: res.user
          });
        } catch (err: any) {
          return sendError(400, err);
        }
      }

      // -----------------------------------------------------------
      // Background Jobs API Routes: /api/v1/jobs[/dispatch|/:id]
      // -----------------------------------------------------------
      if (jobQueue && pathname.startsWith('/api/v1/jobs')) {
        // Dispatch
        if (req.method === 'POST' && pathname === '/api/v1/jobs/dispatch') {
          if (!requireAdmin()) return;
          const body = await readBody();
          const jobName = body.job || body.name;
          if (!jobName) {
            return sendJson(400, {
              status: 'error',
              code: 'E_JOB_NAME_REQUIRED',
              message: 'Job name is required'
            });
          }
          try {
            const record = await jobQueue.dispatch(jobName, body.data ?? {}, {
              delayMs: body.delayMs,
              priority: body.priority,
              retries: body.retries
            });
            return sendJson(202, {
              status: 'accepted',
              jobId: record.id,
              name: record.name,
              jobStatus: record.status,
              createdAt: record.createdAt
            });
          } catch (err: any) {
            return sendError(400, err);
          }
        }

        // List jobs: GET /api/v1/jobs
        if (req.method === 'GET' && pathname === '/api/v1/jobs') {
          if (!requireAdmin()) return;
          const status = url.searchParams.get('status') as any;
          const name = url.searchParams.get('name') || undefined;
          const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!, 10) : undefined;
          const jobs = jobQueue.listJobs({ status, name, limit });
          return sendJson(200, {
            status: 'success',
            count: jobs.length,
            jobs
          });
        }

        // Get single job by ID: GET /api/v1/jobs/:id
        const jobId = pathname.slice('/api/v1/jobs/'.length);
        if (req.method === 'GET' && jobId) {
          if (!requireAdmin()) return;
          const record = jobQueue.getJob(jobId);
          if (!record) {
            return sendJson(404, {
              status: 'error',
              code: 'E_JOB_NOT_FOUND',
              message: `Job with ID "${jobId}" not found`
            });
          }
          return sendJson(200, {
            status: 'success',
            job: record
          });
        }
      }

      // -----------------------------------------------------------
      // Universal Search Route: GET /api/v1/search?q=query
      // -----------------------------------------------------------
      if (req.method === 'GET' && pathname === '/api/v1/search') {
        const query = url.searchParams.get('q') || '';
        const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!, 10) : 20;
        const moduleFilter = url.searchParams.get('module') || undefined;

        if (!searchEngine) {
          return sendJson(501, {
            status: 'error',
            code: 'E_SEARCH_NOT_AVAILABLE',
            message: 'Universal search is not configured on this server'
          });
        }

        const caller = resolveCaller();
        const results = searchEngine.search(query, caller, { limit, module: moduleFilter });
        return sendJson(200, {
          status: 'success',
          ...results
        });
      }

      // -----------------------------------------------------------
      // Notification Routes: /api/v1/notifications[/send|/:id/read]
      // -----------------------------------------------------------
      if (notifications && pathname.startsWith('/api/v1/notifications')) {
        const caller = resolveCaller();

        // 1. GET /api/v1/notifications (List unread for caller)
        if (req.method === 'GET' && pathname === '/api/v1/notifications') {
          if (!caller?.id) {
            return sendJson(401, {
              status: 'error',
              code: 'E_UNAUTHORIZED',
              message: 'Authentication required to view notifications'
            });
          }
          const unread = await notifications.getUnread(caller.id);
          return sendJson(200, {
            status: 'success',
            count: unread.length,
            notifications: unread
          });
        }

        // 2. POST /api/v1/notifications/send (Dispatch notification)
        if (req.method === 'POST' && pathname === '/api/v1/notifications/send') {
          if (!requireAdmin()) return;
          const body = await readBody();
          try {
            const result = await notifications.send(body);
            return sendJson(200, {
              status: 'success',
              result
            });
          } catch (err: any) {
            return sendError(400, err);
          }
        }

        // 3. POST /api/v1/notifications/:id/read (Mark as read)
        if (req.method === 'POST' && pathname.endsWith('/read')) {
          const parts = pathname.slice('/api/v1/notifications/'.length).split('/');
          const notifId = parts[0];
          if (!caller?.id) {
            return sendJson(401, {
              status: 'error',
              code: 'E_UNAUTHORIZED',
              message: 'Authentication required'
            });
          }
          await notifications.markAsRead(notifId, caller.id);
          return sendJson(200, {
            status: 'success',
            message: 'Notification marked as read'
          });
        }
      }

      // -----------------------------------------------------------
      // File Storage & Attachments API Routes
      // -----------------------------------------------------------
      if (pathname === '/api/v1/files/upload' && req.method === 'POST') {
        const caller = resolveCaller();
        if (!caller) {
          return sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required for file upload' });
        }
        const contentType = req.headers['content-type'] || '';
        const rawBuffer = await readRawBufferBody();

        if (contentType.includes('multipart/form-data')) {
          try {
            const parsed = parseMultipartFormData(rawBuffer, contentType);
            const savedFiles = [];
            for (const file of parsed.files) {
              const meta = await fileStorage.save(file.filename, file.data, file.mimeType, {
                uploader_id: caller?.id
              });
              savedFiles.push(meta);
            }
            return sendJson(201, {
              status: 'success',
              data: {
                files: savedFiles,
                fields: parsed.fields
              }
            });
          } catch (err: any) {
            return sendError(400, err);
          }
        } else {
          // Direct binary upload with header filename
          const originalName = (req.headers['x-filename'] as string) || 'upload.bin';
          const mimeType = contentType || 'application/octet-stream';
          const meta = await fileStorage.save(originalName, rawBuffer, mimeType, {
            uploader_id: caller?.id
          });
          return sendJson(201, {
            status: 'success',
            data: { file: meta }
          });
        }
      }

      if (pathname.startsWith('/api/v1/files/')) {
        const fileKeyOrId = pathname.slice('/api/v1/files/'.length);
        if (req.method === 'GET' && fileKeyOrId) {
          const meta = (fileStorage as any).getMetadata?.(fileKeyOrId);
          if (!meta?.is_public) {
            const caller = resolveCaller();
            if (!caller) {
              return sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required to access file' });
            }
            if (!RbacEngine.isAdmin(caller) && meta?.uploader_id && meta.uploader_id !== caller.id) {
              return sendJson(403, { status: 'error', code: 'E_FORBIDDEN', message: 'Access denied to this file' });
            }
          }
          const buffer = await fileStorage.get(fileKeyOrId);
          if (!buffer) {
            return sendJson(404, {
              status: 'error',
              code: 'E_FILE_NOT_FOUND',
              message: `File "${fileKeyOrId}" not found`
            });
          }
          const mime = meta ? meta.mime_type : 'application/octet-stream';
          const disposition = meta ? `inline; filename="${meta.sanitized_name}"` : 'inline';
          res.writeHead(200, {
            'Content-Type': mime,
            'Content-Length': buffer.length,
            'Content-Disposition': disposition,
            'Cache-Control': meta?.is_public ? 'public, max-age=86400' : 'private, no-store'
          });
          return res.end(buffer);
        }

        if (req.method === 'DELETE' && fileKeyOrId) {
          const caller = resolveCaller();
          if (!caller) {
            return sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required to delete file' });
          }
          const meta = (fileStorage as any).getMetadata?.(fileKeyOrId);
          if (!RbacEngine.isAdmin(caller) && (!meta || (meta.uploader_id && meta.uploader_id !== caller.id))) {
            return sendJson(403, { status: 'error', code: 'E_FORBIDDEN', message: 'Permission denied to delete this file' });
          }
          const deleted = await fileStorage.delete(fileKeyOrId);
          if (!deleted) {
            return sendJson(404, {
              status: 'error',
              code: 'E_FILE_NOT_FOUND',
              message: `File "${fileKeyOrId}" not found`
            });
          }
          return sendJson(200, {
            status: 'success',
            message: `File "${fileKeyOrId}" deleted successfully`
          });
        }
      }

      // -----------------------------------------------------------
      // Payments Engine API: /api/v1/payments[/order|/verify|/webhook]
      // -----------------------------------------------------------
      if (pathname.startsWith('/api/v1/payments')) {
        if (req.method === 'POST' && pathname === '/api/v1/payments/order') {
          const body = await readBody();
          if (
            typeof body.amount !== 'number' ||
            !Number.isFinite(body.amount) ||
            body.amount <= 0 ||
            body.amount > 10_000_000 ||
            Math.abs(Math.round(body.amount * 100) - body.amount * 100) > 1e-6
          ) {
            return sendJson(400, {
              status: 'error',
              code: 'E_INVALID_AMOUNT',
              message: 'Valid positive amount (max 2 decimal places, <= 10,000,000) is required'
            });
          }

          const order = await paymentGateway.createOrder({
            amount: body.amount,
            currency: body.currency,
            orderId: body.order_id || body.orderId,
            customerName: body.customer_name || body.customerName,
            customerEmail: body.customer_email || body.customerEmail,
            customerPhone: body.customer_phone || body.customerPhone,
            notes: body.notes,
            returnUrl: body.return_url || body.returnUrl
          });

          return sendJson(200, {
            status: 'success',
            order
          });
        }

        if (req.method === 'POST' && pathname === '/api/v1/payments/verify') {
          const body = await readBody();
          const verified = await paymentGateway.verifyPayment({
            gatewayOrderId: body.gatewayOrderId || body.order_id || body.gateway_order_id,
            gatewayPaymentId: body.gatewayPaymentId || body.payment_id || body.gateway_payment_id,
            gatewaySignature: body.gatewaySignature || body.signature || body.gateway_signature,
            payload: body
          });

          return sendJson(200, {
            status: 'success',
            verified
          });
        }

        if (req.method === 'POST' && pathname === '/api/v1/payments/webhook') {
          const rawBody = await readTextBody();
          const headers = req.headers as Record<string, string>;
          const event = await paymentGateway.parseWebhook(rawBody, headers);

          if (!event.verified) {
            return sendJson(401, {
              status: 'error',
              code: 'E_WEBHOOK_SIGNATURE_INVALID',
              message: 'Webhook signature verification failed'
            });
          }

          if (event.paymentId) {
            const dbAdapter = registry?.adapter;
            let alreadyProcessed = processedWebhookPayments.has(event.paymentId);

            if (!alreadyProcessed && dbAdapter) {
              try {
                await dbAdapter.execute(`
                  CREATE TABLE IF NOT EXISTS nandi_webhook_events (
                    payment_id TEXT PRIMARY KEY,
                    order_id TEXT,
                    provider TEXT,
                    processed_at TEXT NOT NULL
                  );
                `);
                const existing = await dbAdapter.query<any>(
                  `SELECT payment_id FROM nandi_webhook_events WHERE payment_id = ? LIMIT 1`,
                  [event.paymentId]
                );
                if (existing && existing.length > 0) {
                  alreadyProcessed = true;
                } else {
                  await dbAdapter.execute(
                    `INSERT INTO nandi_webhook_events (payment_id, order_id, provider, processed_at) VALUES (?, ?, ?, ?)`,
                    [event.paymentId, event.orderId || null, paymentGateway.provider, new Date().toISOString()]
                  );
                }
              } catch {
                // If table/insert fails due to unique constraint race, treat as already processed
                alreadyProcessed = true;
              }
            }

            if (alreadyProcessed) {
              return sendJson(200, {
                status: 'success',
                received: true,
                idempotentReplay: true,
                event
              });
            }

            processedWebhookPayments.add(event.paymentId);
          }

          return sendJson(200, {
            status: 'success',
            received: true,
            idempotentReplay: false,
            event
          });
        }
      }

      // -----------------------------------------------------------
      // Barcode & QR Code Engine: /api/v1/system/barcode
      // -----------------------------------------------------------
      if ((req.method === 'GET' || req.method === 'POST') && pathname === '/api/v1/system/barcode') {
        let text = '';
        let format = 'qr';
        let size = 200;
        let height = 60;
        let returnType = 'svg';

        if (req.method === 'GET') {
          const urlObj = new URL(req.url!, `http://${req.headers.host || 'localhost'}`);
          text = urlObj.searchParams.get('text') || '';
          format = (urlObj.searchParams.get('format') || 'qr').toLowerCase();
          size = parseInt(urlObj.searchParams.get('size') || '200', 10);
          height = parseInt(urlObj.searchParams.get('height') || '60', 10);
          returnType = (urlObj.searchParams.get('type') || 'svg').toLowerCase();
        } else {
          const body = await readBody();
          text = body.text || '';
          format = (body.format || 'qr').toLowerCase();
          size = body.size || 200;
          height = body.height || 60;
          returnType = (body.type || 'svg').toLowerCase();
        }

        if (!text) {
          return sendJson(400, {
            status: 'error',
            code: 'E_MISSING_TEXT',
            message: 'Parameter "text" is required for barcode/QR code generation'
          });
        }

        try {
          if (format === 'code128' || format === 'barcode') {
            if (returnType === 'json' || returnType === 'dataurl') {
              const dataUrl = generateCode128DataUrl(text, { height });
              return sendJson(200, { status: 'success', format: 'code128', dataUrl, text });
            }
            const svg = generateCode128Svg(text, { height });
            res.writeHead(200, {
              'Content-Type': 'image/svg+xml',
              'Cache-Control': 'public, max-age=31536000'
            });
            return res.end(svg);
          } else {
            // QR Code
            if (returnType === 'json' || returnType === 'dataurl') {
              const dataUrl = generateQrCodeDataUrl(text, { size });
              return sendJson(200, { status: 'success', format: 'qr', dataUrl, text });
            }
            const svg = generateQrCodeSvg(text, { size });
            res.writeHead(200, {
              'Content-Type': 'image/svg+xml',
              'Cache-Control': 'public, max-age=31536000'
            });
            return res.end(svg);
          }
        } catch (err: any) {
          return sendJson(400, {
            status: 'error',
            code: 'E_BARCODE_GENERATION_FAILED',
            message: err.message
          });
        }
      }

      // -----------------------------------------------------------
      // Model Context Protocol (MCP) AI Tool Routes
      // -----------------------------------------------------------
      if (pathname === '/api/v1/mcp' && req.method === 'POST') {
        const caller = resolveCaller() || { id: 'anonymous', role: 'guest', email: 'guest@nandi.local' };
        const body = await readBody();
        const jsonrpcId = body.id ?? null;

        // MCP JSON-RPC 2.0 Dispatcher
        if (body.method === 'initialize') {
          return sendJson(200, {
            jsonrpc: '2.0',
            id: jsonrpcId,
            result: {
              protocolVersion: '2024-11-05',
              serverInfo: {
                name: 'nandi-mcp-server',
                version: '1.0.0'
              },
              capabilities: {
                tools: {}
              }
            }
          });
        }

        if (body.method === 'ping') {
          return sendJson(200, {
            jsonrpc: '2.0',
            id: jsonrpcId,
            result: {}
          });
        }

        if (body.method === 'tools/list') {
          const tools = mcpRegistry
            ? mcpRegistry.getAuthorizedTools({ userId: caller.id, roles: caller.roles || [caller.role] })
            : [];
          return sendJson(200, {
            jsonrpc: '2.0',
            id: jsonrpcId,
            result: { tools }
          });
        }

        if (body.method === 'tools/call') {
          if (!mcpRegistry) {
            return sendJson(501, {
              jsonrpc: '2.0',
              id: jsonrpcId,
              error: { code: -32601, message: 'MCP Tool Registry not configured' }
            });
          }
          try {
            const toolName = body.params?.name;
            const args = body.params?.arguments || {};
            const result = await mcpRegistry.executeTool(
              toolName,
              args,
              { userId: caller.id, roles: caller.roles || [caller.role] }
            );
            return sendJson(200, {
              jsonrpc: '2.0',
              id: jsonrpcId,
              result
            });
          } catch (err: any) {
            return sendJson(200, {
              jsonrpc: '2.0',
              id: jsonrpcId,
              result: {
                content: [{ type: 'text', text: `Error: ${err.message}` }],
                isError: true
              }
            });
          }
        }

        return sendJson(400, {
          jsonrpc: '2.0',
          id: jsonrpcId,
          error: { code: -32601, message: `Method "${body.method}" not found` }
        });
      }

      if (pathname === '/api/v1/mcp/sse' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });
        res.write(`event: endpoint\ndata: /api/v1/mcp\n\n`);
        return;
      }

      // -----------------------------------------------------------
      // Declarative Reporting API Routes
      // -----------------------------------------------------------
      if (pathname === '/api/v1/reports' && req.method === 'GET') {
        const caller = resolveCaller();
        if (!caller) {
          return sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required to view reports' });
        }
        const reports = reportEngine ? reportEngine.getAllReports() : [];
        return sendJson(200, {
          status: 'success',
          reports
        });
      }

      if (pathname.startsWith('/api/v1/reports/')) {
        const caller = resolveCaller();
        if (!caller) {
          return sendJson(401, { status: 'error', code: 'E_UNAUTHORIZED', message: 'Authentication required to run reports' });
        }
        const reportParts = pathname.slice('/api/v1/reports/'.length).split('/');
        const reportName = reportParts[0];
        const isCsv = reportParts[1] === 'csv';

        if (!reportEngine) {
          return sendJson(501, {
            status: 'error',
            code: 'E_REPORTS_NOT_AVAILABLE',
            message: 'Reporting engine is not configured'
          });
        }

        try {
          const result = await reportEngine.execute(reportName);
          if (isCsv) {
            const csv = reportEngine.exportCsv(result);
            return sendCsv(200, csv, `${reportName}_report.csv`);
          }
          return sendJson(200, {
            status: 'success',
            data: result
          });
        } catch (err: any) {
          return sendError(400, err);
        }
      }

      // -----------------------------------------------------------
      // Auto-CRUD REST API Routes: /api/v1/:entity[/:id][/restore]
      // -----------------------------------------------------------
      if (pathname.startsWith('/api/v1/')) {
        const parts = pathname.slice('/api/v1/'.length).split('/');
        const entityName = parts[0];
        const recordId = parts[1];
        const subAction = parts[2];

        if (registry && entityName) {
          const caller = resolveCaller();
          const tenant = tenancy ? tenancy.resolveTenant(req, caller) : undefined;

          let activeRegistry = registry;
          let activeAuditTracker = auditTracker;
          if (tenancy?.mode === 'db_isolated' && tenantDbManager) {
            if (!tenant) {
              return sendJson(400, {
                status: 'error',
                code: 'E_TENANT_REQUIRED',
                message: 'Tenant context is required in db_isolated tenancy mode.'
              });
            }
            const tenantRes = await tenantDbManager.getTenantResources(tenant, registry);
            activeRegistry = tenantRes.registry;
            activeAuditTracker = tenantRes.auditTracker;
          }

          const repo = activeRegistry.getRepository(entityName);
          const compiledEntity = activeRegistry.getEntity(entityName);

          if (!repo || !compiledEntity) {
            return sendJson(404, {
              status: 'error',
              code: 'E_ENTITY_NOT_FOUND',
              message: `Entity "${entityName}" not found in registry`,
              availableEntities: activeRegistry.getAllEntities().map((e) => e.spec.entity)
            });
          }

          // CSV Template Download: GET /api/v1/:entity/template/csv
          if (req.method === 'GET' && recordId === 'template' && subAction === 'csv') {
            const csv = generateCsvTemplate(compiledEntity);
            return sendCsv(200, csv, `${compiledEntity.spec.entity}_template.csv`);
          }

          // CSV Export: GET /api/v1/:entity/export/csv
          if (req.method === 'GET' && recordId === 'export' && subAction === 'csv') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            let queryOptions = parseQueryParams(url.searchParams, compiledEntity);
            try {
              queryOptions = RbacEngine.applyRowLevelSecurity(compiledEntity, queryOptions, caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            if (tenancy && tenant) {
              queryOptions = tenancy.applyTenantFilter(compiledEntity, queryOptions, tenant);
            }

            const records = repo.findMany(queryOptions);
            const filteredRecords = RbacEngine.filterVisibleFields(compiledEntity, records, caller);
            const csv = exportToCsv(filteredRecords);
            return sendCsv(200, csv, `${compiledEntity.spec.entity}_export.csv`);
          }

          // CSV Import: POST /api/v1/:entity/import/csv
          if (req.method === 'POST' && recordId === 'import' && subAction === 'csv') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'create', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const csvText = await readTextBody();
            try {
              const tenantId =
                tenancy && tenant && tenancy.hasTenantField(compiledEntity) ? tenant.tenantId : undefined;
              const result = await importFromCsv(repo, compiledEntity, csvText, {
                user: caller,
                tenantId
              });
              return sendJson(200, {
                status: 'success',
                message: `Imported ${result.inserted} new and updated ${result.updated} records.`,
                ...result
              });
            } catch (err: any) {
              return sendError(400, err);
            }
          }

          // 1. GET /api/v1/:entity (List records)
          if (req.method === 'GET' && !recordId) {
            // Level 2: Entity permission check
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            let queryOptions = parseQueryParams(url.searchParams, compiledEntity);

            // Level 5: Row-Level Security auto-injection
            try {
              queryOptions = RbacEngine.applyRowLevelSecurity(compiledEntity, queryOptions, caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            // Multi-tenancy filter auto-injection
            if (tenancy && tenant) {
              queryOptions = tenancy.applyTenantFilter(compiledEntity, queryOptions, tenant);
            }

            const records = repo.findMany(queryOptions);

            // Level 4: Strip restricted fields based on visible_to
            const filteredRecords = RbacEngine.filterVisibleFields(compiledEntity, records, caller);

            return sendJson(200, {
              status: 'success',
              data: filteredRecords,
              meta: {
                limit: queryOptions.limit || records.length,
                offset: queryOptions.offset || 0,
                count: records.length
              }
            });
          }

          // 2. GET /api/v1/:entity/:id (Find by ID)
          if (req.method === 'GET' && recordId && !subAction) {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const includeDeleted = url.searchParams.get('include_deleted') === 'true';
            const record = repo.findById(recordId, { includeDeleted });

            if (!record) {
              return sendJson(404, {
                status: 'error',
                code: 'E_RECORD_NOT_FOUND',
                message: `Record with ID "${recordId}" not found in ${compiledEntity.spec.entity}`
              });
            }

            // Level 5: Anti-IDOR ownership verification
            try {
              RbacEngine.verifyRecordOwnership(compiledEntity, record, caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            // Multi-tenancy isolation check
            if (tenancy && tenant) {
              try {
                tenancy.verifyTenantIsolation(compiledEntity, record, tenant);
              } catch (err: any) {
                return sendError(403, err);
              }
            }

            // Level 4: Strip restricted fields
            const filtered = RbacEngine.filterVisibleFields(compiledEntity, record, caller);
            return sendJson(200, {
              status: 'success',
              data: filtered
            });
          }

          // 3. POST /api/v1/:entity (Create record or bulk records)
          if (req.method === 'POST' && !recordId) {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'create', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const rawPayload = await readBody();

            if (Array.isArray(rawPayload)) {
              const processedItems: any[] = [];
              for (const rawItem of rawPayload) {
                let item = RbacEngine.sanitizePayload(compiledEntity, rawItem, caller);
                if (item.id === undefined || item.id === null || item.id === '') {
                  const idStrategy = (compiledEntity.spec.settings as any)?.id_strategy || 'uuid';
                  if (idStrategy === 'uuid') {
                    item.id = randomUUID();
                  } else if (idStrategy === 'sequence' && (repo as any).adapter) {
                    const series = (compiledEntity.spec.settings as any)?.naming_series || `${compiledEntity.spec.entity.slice(0, 3).toUpperCase()}-.YYYY.-.#####`;
                    item.id = await DocumentSequenceEngine.next((repo as any).adapter, series);
                  } else if (idStrategy !== 'autoincrement') {
                    item.id = randomUUID();
                  }
                }
                // Inject owner if RLS is configured
                const rls = (compiledEntity.spec.settings as any)?.rls;
                if (rls?.owner_field && caller?.id && !item[rls.owner_field]) {
                  item[rls.owner_field] = caller.id;
                }
                if (tenancy && tenant) {
                  item = tenancy.injectTenantId(compiledEntity, item, tenant);
                }
                compiledEntity.validator.parse(item);
                processedItems.push(item);
              }
              const result = await repo.save(processedItems);
              return sendJson(201, {
                status: 'success',
                meta: result
              });
            } else {
              let payload = RbacEngine.sanitizePayload(compiledEntity, rawPayload, caller);
              if (payload.id === undefined || payload.id === null || payload.id === '') {
                const idStrategy = (compiledEntity.spec.settings as any)?.id_strategy || 'uuid';
                if (idStrategy === 'uuid') {
                  payload.id = randomUUID();
                } else if (idStrategy === 'sequence' && (repo as any).adapter) {
                  const series = (compiledEntity.spec.settings as any)?.naming_series || `${compiledEntity.spec.entity.slice(0, 3).toUpperCase()}-.YYYY.-.#####`;
                  payload.id = await DocumentSequenceEngine.next((repo as any).adapter, series);
                } else if (idStrategy !== 'autoincrement') {
                  payload.id = randomUUID();
                }
              }
              const rls = (compiledEntity.spec.settings as any)?.rls;
              if (rls?.owner_field && caller?.id && !payload[rls.owner_field]) {
                payload[rls.owner_field] = caller.id;
              }
              if (tenancy && tenant) {
                payload = tenancy.injectTenantId(compiledEntity, payload, tenant);
              }
              const validated: any = compiledEntity.validator.parse(payload);
              await repo.save(validated);
              const created = repo.findById(String(validated.id));

              if (auditTracker && (compiledEntity.spec.settings as any)?.track_changes !== false) {
                await auditTracker.record({
                  entity: compiledEntity.spec.entity,
                  recordId: created.id,
                  action: 'create',
                  newRecord: created,
                  userId: caller?.id,
                  userEmail: caller?.email,
                  ipAddress: clientIp
                });
              }

              if (pubsub) {
                pubsub.publish(`entity:${compiledEntity.spec.entity}`, 'record:created', created);
              }

              const filtered = RbacEngine.filterVisibleFields(compiledEntity, created, caller);
              return sendJson(201, {
                status: 'success',
                data: filtered
              });
            }
          }

          // 4. PUT or PATCH /api/v1/:entity/:id (Update record)
          if ((req.method === 'PUT' || req.method === 'PATCH') && recordId && !subAction) {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'update', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const existingRecord = repo.findById(recordId);
            if (!existingRecord) {
              return sendJson(404, {
                status: 'error',
                code: 'E_RECORD_NOT_FOUND',
                message: `Record "${recordId}" not found before update`
              });
            }

            // Level 5: Anti-IDOR ownership verification
            try {
              RbacEngine.verifyRecordOwnership(compiledEntity, existingRecord, caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            // Multi-tenancy isolation check
            if (tenancy && tenant) {
              try {
                tenancy.verifyTenantIsolation(compiledEntity, existingRecord, tenant);
              } catch (err: any) {
                return sendError(403, err);
              }
            }

            const rawPayload = await readBody();
            // Level 4: Anti-mass assignment sanitize
            let payload = RbacEngine.sanitizePayload(compiledEntity, rawPayload, caller);
            if (tenancy && tenant) {
              payload = tenancy.injectTenantId(compiledEntity, payload, tenant);
            }

            const headerVer = req.headers['x-expected-version'];
            const expectedVersion = headerVer ? parseInt(headerVer as string, 10) : payload._lock_version;

            try {
              const updated = repo.update(recordId, payload, { expectedVersion });

              if (auditTracker && (compiledEntity.spec.settings as any)?.track_changes !== false) {
                await auditTracker.record({
                  entity: compiledEntity.spec.entity,
                  recordId,
                  action: 'update',
                  oldRecord: existingRecord,
                  newRecord: updated,
                  userId: caller?.id,
                  userEmail: caller?.email,
                  ipAddress: clientIp
                });
              }

              if (pubsub) {
                pubsub.publish(`entity:${compiledEntity.spec.entity}`, 'record:updated', updated);
                pubsub.publish(`record:${compiledEntity.spec.entity}:${recordId}`, 'record:updated', updated);
              }

              const filtered = RbacEngine.filterVisibleFields(compiledEntity, updated, caller);
              return sendJson(200, {
                status: 'success',
                data: filtered
              });
            } catch (err: any) {
              if (err instanceof NandiDiagnosticError && err.code === 'E_CONCURRENCY_CONFLICT') {
                return sendError(409, err);
              }
              throw err;
            }
          }

          // 5. DELETE /api/v1/:entity/:id (Soft-delete or Purge)
          if (req.method === 'DELETE' && recordId && !subAction) {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'delete', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const existingRecord = repo.findById(recordId, { includeDeleted: true });
            if (!existingRecord) {
              return sendJson(404, {
                status: 'error',
                code: 'E_RECORD_NOT_FOUND',
                message: `Record "${recordId}" not found before delete`
              });
            }

            // Level 5: Anti-IDOR ownership verification
            try {
              RbacEngine.verifyRecordOwnership(compiledEntity, existingRecord, caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            // Multi-tenancy isolation check
            if (tenancy && tenant) {
              try {
                tenancy.verifyTenantIsolation(compiledEntity, existingRecord, tenant);
              } catch (err: any) {
                return sendError(403, err);
              }
            }

            const force = url.searchParams.get('force') === 'true';
            const success = repo.delete(recordId, { force, userId: caller?.id });

            if (auditTracker && (compiledEntity.spec.settings as any)?.track_changes !== false) {
              await auditTracker.record({
                entity: compiledEntity.spec.entity,
                recordId,
                action: 'delete',
                oldRecord: existingRecord,
                userId: caller?.id,
                userEmail: caller?.email,
                ipAddress: clientIp
              });
            }

            if (pubsub) {
              pubsub.publish(`entity:${compiledEntity.spec.entity}`, 'record:deleted', { id: recordId, purged: force });
            }

            return sendJson(200, {
              status: 'success',
              message: force ? 'Record permanently purged' : 'Record moved to recycle bin',
              purged: force,
              success
            });
          }

          // 6. POST /api/v1/:entity/:id/restore (Recycle bin restore)
          if (req.method === 'POST' && recordId && subAction === 'restore') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'update', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            const restored = repo.restore(recordId);
            return sendJson(200, {
              status: 'success',
              message: 'Record restored from recycle bin',
              success: restored
            });
          }

          // 7. GET /api/v1/:entity/:id/available-actions (Dynamic Action Discovery)
          if (req.method === 'GET' && recordId && subAction === 'available-actions') {
            const record = repo.findById(recordId);
            if (!record) {
              return sendJson(404, {
                status: 'error',
                code: 'E_RECORD_NOT_FOUND',
                message: `Record "${recordId}" not found`
              });
            }
            const actions = WorkflowEngine.getAvailableActions(compiledEntity, record, caller);
            return sendJson(200, {
              status: 'success',
              data: actions
            });
          }

          // 8. POST /api/v1/:entity/:id/action/:actionName (Execute Workflow Transition)
          if (req.method === 'POST' && recordId && subAction === 'action' && parts[3]) {
            const actionName = parts[3];
            const body = await readBody();
            try {
              const result = await WorkflowEngine.executeTransition(
                compiledEntity,
                repo,
                recordId,
                actionName,
                caller,
                body
              );
              return sendJson(200, {
                status: 'success',
                data: result
              });
            } catch (err: any) {
              const statusCode = err.code === 'E_PERMISSION_DENIED' ? 403 : 422;
              return sendError(statusCode, err);
            }
          }

          const authorizeRecordAccess = (id: string): Record<string, any> | null => {
            const target = repo.findById(id);
            if (!target) {
              sendJson(404, {
                status: 'error',
                code: 'E_RECORD_NOT_FOUND',
                message: `Record "${id}" of entity "${entityName}" not found`
              });
              return null;
            }
            try {
              RbacEngine.verifyRecordOwnership(compiledEntity, target, caller);
              if (tenancy && tenant) {
                tenancy.verifyTenantIsolation(compiledEntity, target, tenant);
              }
            } catch (err: any) {
              sendError(403, err);
              return null;
            }
            return target;
          };

          // 9. GET /api/v1/:entity/:id/history (Time Machine Timeline)
          if (req.method === 'GET' && recordId && subAction === 'history') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            if (!authorizeRecordAccess(recordId)) return;

            if (!activeAuditTracker) {
              return sendJson(501, {
                status: 'error',
                code: 'E_AUDIT_NOT_CONFIGURED',
                message: 'Audit tracker is not enabled on this server'
              });
            }

            const rawHistory = await activeAuditTracker.getHistory(compiledEntity.spec.entity, recordId);
            const history = RbacEngine.isAdmin(caller)
              ? rawHistory
              : rawHistory.map((entry: any) => ({
                  ...entry,
                  snapshot: entry.snapshot
                    ? RbacEngine.filterVisibleFields(compiledEntity, entry.snapshot, caller)
                    : entry.snapshot,
                  changes: entry.changes
                    ? RbacEngine.filterVisibleFields(compiledEntity, entry.changes, caller)
                    : entry.changes
                }));
            return sendJson(200, {
              status: 'success',
              entity: compiledEntity.spec.entity,
              recordId,
              count: history.length,
              history
            });
          }

          // 10. POST /api/v1/:entity/:id/restore-version/:versionId (Point-in-Time Rollback)
          if (
            req.method === 'POST' &&
            recordId &&
            (subAction === 'restore-version' || (subAction === 'restore' && parts[3]))
          ) {
            const versionId = subAction === 'restore-version' ? parts[3] : parts[3];
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'update', caller);
            } catch (err: any) {
              return sendError(403, err);
            }

            if (!authorizeRecordAccess(recordId)) return;

            if (!activeAuditTracker) {
              return sendJson(501, {
                status: 'error',
                code: 'E_AUDIT_NOT_CONFIGURED',
                message: 'Audit tracker is not enabled on this server'
              });
            }

            try {
              const restored = await activeAuditTracker.rollbackToVersion(
                repo,
                compiledEntity.spec.entity,
                recordId,
                versionId,
                caller ? { id: caller.id, email: caller.email, ip: clientIp } : undefined
              );
              return sendJson(200, {
                status: 'success',
                message: `Record successfully rolled back to version "${versionId}"`,
                data: restored
              });
            } catch (err: any) {
              return sendError(400, err);
            }
          }

          // 11. POST /api/v1/:entity/:id/submit
          if (req.method === 'POST' && recordId && subAction === 'submit') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'update', caller);
            } catch (err: any) {
              return sendError(403, err);
            }
            if (!authorizeRecordAccess(recordId)) return;
            try {
              const submitted = repo.submit(recordId, { user: caller });
              if (pubsub) {
                pubsub.publish(`entity:${compiledEntity.spec.entity}`, 'record:submitted', {
                  id: recordId,
                  entity: compiledEntity.spec.entity
                });
              }
              return sendJson(200, {
                status: 'success',
                message: `Document "${recordId}" successfully submitted`,
                data: submitted
              });
            } catch (err: any) {
              return sendError(422, err);
            }
          }

          // 12. POST /api/v1/:entity/:id/cancel
          if (req.method === 'POST' && recordId && subAction === 'cancel') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'update', caller);
            } catch (err: any) {
              return sendError(403, err);
            }
            if (!authorizeRecordAccess(recordId)) return;
            try {
              const cancelled = repo.cancel(recordId, { user: caller });
              if (pubsub) {
                pubsub.publish(`entity:${compiledEntity.spec.entity}`, 'record:cancelled', {
                  id: recordId,
                  entity: compiledEntity.spec.entity
                });
              }
              return sendJson(200, {
                status: 'success',
                message: `Document "${recordId}" successfully cancelled`,
                data: cancelled
              });
            } catch (err: any) {
              return sendError(422, err);
            }
          }

          // 13. POST /api/v1/:entity/:id/amend
          if (req.method === 'POST' && recordId && subAction === 'amend') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'create', caller);
            } catch (err: any) {
              return sendError(403, err);
            }
            if (!authorizeRecordAccess(recordId)) return;
            try {
              const draft = await repo.amend(recordId, { user: caller });
              return sendJson(201, {
                status: 'success',
                message: `Amendment draft created successfully from "${recordId}"`,
                data: draft
              });
            } catch (err: any) {
              return sendError(422, err);
            }
          }

          // 14. GET /api/v1/:entity/:id/print
          if (req.method === 'GET' && recordId && subAction === 'print') {
            try {
              RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
            } catch (err: any) {
              return sendError(403, err);
            }
            const record = authorizeRecordAccess(recordId);
            if (!record) return;
            const visibleRecord = RbacEngine.filterVisibleFields(compiledEntity, record, caller);
            const formatName = url.searchParams.get('format') || 'standard';
            const spec = printEngine.getFormat(compiledEntity.spec.entity, formatName) || {
              name: 'standard',
              entity: compiledEntity.spec.entity,
              title: compiledEntity.spec.label || compiledEntity.spec.entity,
              sections: [
                {
                  columns: 2,
                  fields: compiledEntity.spec.fields.map((f) => ({
                    key: f.key,
                    label: f.label,
                    format: f.type === 'currency' ? 'currency' : (f.type === 'date' ? 'date' : undefined)
                  }))
                }
              ]
            };
            const html = printEngine.render(spec, visibleRecord);
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(html);
          }
        }
      }

      // -----------------------------------------------------------
      // UI / Studio Routes (Disabled in Headless API Mode)
      // -----------------------------------------------------------
      if (mode === 'api') {
        if (pathname === '/' || pathname === '/studio' || pathname === '/admin' || pathname.startsWith('/studio/')) {
          return sendJson(200, {
            name: 'NANDI Microkernel',
            status: 'online',
            mode: 'api',
            endpoints: '/api/v1',
            openapi: '/api/v1/openapi.json',
            health: '/api/v1/health'
          });
        }
      } else {
        // Dedicated Login Screen
        if (req.method === 'GET' && (pathname === '/login' || pathname === '/auth' || pathname === '/auth/login')) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          const { getLoginScreenHtml } = await import('../ui/generator.js');
          res.end(getLoginScreenHtml({ appName: options.appName || 'NANDI Studio' }));
          return;
        }

        // Logout Route
        if (req.method === 'GET' && (pathname === '/logout' || pathname === '/auth/logout')) {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Set-Cookie': 'nandi_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
          });
          res.end(`<!DOCTYPE html><html><body><script>localStorage.removeItem('nandi_token');localStorage.removeItem('nandi_user');localStorage.removeItem('nandi_refresh_token');window.location.href='/login';</script></body></html>`);
          return;
        }

        if (req.method === 'GET' && (pathname === '/admin' || pathname === '/studio' || pathname === '/' || pathname.startsWith('/studio/'))) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          if (registry) {
            res.end(getFullAdminConsoleHtml(registry, reportEngine));
          } else {
            res.end(getStudioHtml());
          }
          return;
        }

        if (req.method === 'GET' && (pathname === '/builder' || pathname === '/designer' || pathname === '/schema-designer')) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          const { getVisualEntityBuilderHtml } = await import('../ui/generator.js');
          res.end(getVisualEntityBuilderHtml(registry));
          return;
        }
      }

      // 404 Route
      return sendJson(404, {
        status: 'error',
        code: 'E_NOT_FOUND',
        message: `Route "${req.method} ${pathname}" not found`
      });
    } catch (err: any) {
      return sendError(500, err);
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (pubsub) {
      handleWebSocketUpgrade(req, socket, head, pubsub);
    } else {
      socket.destroy();
    }
  });

  return server;
}

/**
 * Modern Nandi Studio UI HTML
 */
function getStudioHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Nandi Studio — Entity Builder & Sandbox</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f141c; color: #e2e8f0; height: 100vh; display: flex; flex-direction: column; }
    header { background: #18202c; border-bottom: 1px solid #2d3748; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; }
    .logo { display: flex; align-items: center; gap: 12px; font-weight: bold; font-size: 18px; color: #fff; }
    .badge { background: #e65100; color: #fff; padding: 2px 8px; border-radius: 4px; font-size: 11px; text-transform: uppercase; font-weight: 700; }
    .container { display: flex; flex: 1; overflow: hidden; }
    .pane { flex: 1; display: flex; flex-direction: column; border-right: 1px solid #2d3748; padding: 20px; overflow-y: auto; }
    .pane:last-child { border-right: none; }
    h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.5px; color: #94a3b8; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between; }
    textarea { width: 100%; background: #0a0e14; border: 1px solid #2d3748; color: #e2e8f0; font-family: ui-monospace, Menlo, Monaco, monospace; font-size: 13px; padding: 12px; border-radius: 6px; outline: none; resize: vertical; }
    textarea:focus { border-color: #3b82f6; }
    .btn { background: #2563eb; color: #fff; border: none; padding: 10px 18px; border-radius: 6px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 8px; font-size: 14px; }
    .btn:hover { background: #1d4ed8; }
    .btn-test { background: #ea580c; }
    .btn-test:hover { background: #c2410c; }
  </style>
</head>
<body>
  <header>
    <div class="logo">
      <span>🐂 NANDI Studio</span>
      <span class="badge">Microkernel</span>
    </div>
    <div style="font-size: 13px; color: #94a3b8;">
      Auto-CRUD REST Engine Active
    </div>
  </header>
  <div class="container">
    <div class="pane">
      <h2>Entity Specification (JSON)</h2>
      <textarea id="spec" rows="22">{
  "entity": "Product",
  "label": "Inventory Product",
  "module": "inventory",
  "table_name": "products",
  "fields": [
    { "key": "name", "label": "Product Name", "type": "string", "required": true },
    { "key": "sku", "label": "SKU", "type": "string", "unique": true, "required": true },
    { "key": "unit_price", "label": "Unit Price", "type": "currency", "required": true },
    { "key": "stock_qty", "label": "Stock Quantity", "type": "number", "default": 0 }
  ]
}</textarea>
      <div style="margin-top: 16px;">
        <button class="btn btn-test" onclick="runTest()">▶ Test Entity Before Finalizing</button>
      </div>
    </div>
    <div class="pane">
      <h2>Diagnostic & Verification Output</h2>
      <pre id="output" style="background: #0a0e14; border: 1px solid #2d3748; border-radius: 6px; padding: 16px; font-size: 13px; font-family: ui-monospace, Menlo, Monaco, monospace; flex: 1; overflow-y: auto;">Click "Test Entity" to verify schema compilation, DDL preview, and dry-run storage.</pre>
    </div>
  </div>
  <script>
    async function runTest() {
      const output = document.getElementById('output');
      output.textContent = 'Validating and simulating in sandbox...';
      try {
        const spec = JSON.parse(document.getElementById('spec').value);
        const res = await fetch('/api/v1/system/test-entity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spec, sampleRecord: { name: 'Sample Item', sku: 'SKU-' + Date.now(), unit_price: 49.99, stock_qty: 10 } })
        });
        const data = await res.json();
        output.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        output.textContent = 'Error: ' + err.message;
      }
    }
  </script>
</body>
</html>`;
}
