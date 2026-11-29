import { SQLiteAdapter } from '../storage/sqlite.js';
import { EntityRegistry } from '../registry/entity.js';
import { compileEntity } from '../schema/compiler.js';
import { MemoryJobQueue } from '../jobs/memory-queue.js';
import { PubSubHub } from '../realtime/pubsub.js';
import { AuditTracker } from '../audit/tracker.js';
import { UniversalSearchEngine } from '../search/engine.js';
import { NotificationDispatcher, MockEmailSender } from '../notifications/dispatcher.js';
import { TenancyEngine } from '../tenancy/engine.js';
import { I18nEngine } from '../i18n/engine.js';
import { createServer } from '../server/http.js';
import { signJwt } from '../auth/token.js';
import type { EntitySpec } from '../schema/types.js';

export interface TestAppOptions {
  entities?: EntitySpec[];
  jwtSecret?: string;
  tenancy?: boolean;
}

export interface TestApp {
  db: SQLiteAdapter;
  registry: EntityRegistry;
  queue: MemoryJobQueue;
  pubsub: PubSubHub;
  audit: AuditTracker;
  search: UniversalSearchEngine;
  notifications: NotificationDispatcher;
  emailSender: MockEmailSender;
  tenancy?: TenancyEngine;
  i18n: I18nEngine;
  jwtSecret: string;
  createToken(claims: { sub: string; role?: string; tenant_id?: string; [k: string]: any }): string;
  request(path: string, options?: RequestInit & { token?: string }): Promise<Response>;
  close(): Promise<void>;
}

export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);
  const queue = new MemoryJobQueue();
  const pubsub = new PubSubHub();
  const audit = new AuditTracker(db);
  const search = new UniversalSearchEngine(registry);
  const emailSender = new MockEmailSender();
  const notifications = new NotificationDispatcher(db, pubsub, emailSender);
  const i18n = new I18nEngine('en');
  const jwtSecret = options.jwtSecret || 'test-harness-secret-key';

  const tenancy = options.tenancy ? new TenancyEngine() : undefined;

  // Register entities if provided
  if (options.entities) {
    for (const spec of options.entities) {
      const compiled = compileEntity(spec);
      db.syncTable(compiled);
      registry.register(compiled);
    }
  }

  const server = createServer({
    registry,
    jobQueue: queue,
    auditTracker: audit,
    pubsub,
    searchEngine: search,
    notifications,
    tenancy,
    i18n,
    jwtSecret,
    port: 0
  });

  await new Promise<void>(resolve => server.listen(0, resolve));
  const serverPort = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${serverPort}`;

  const createToken = (claims: any) => {
    return signJwt({ role: 'admin', ...claims }, jwtSecret);
  };

  const request = async (reqPath: string, reqOpts: RequestInit & { token?: string } = {}) => {
    const headers: Record<string, string> = {
      ...(reqOpts.headers as any)
    };
    if (reqOpts.token) {
      headers['Authorization'] = `Bearer ${reqOpts.token}`;
    }
    const url = reqPath.startsWith('http') ? reqPath : `${baseUrl}${reqPath.startsWith('/') ? '' : '/'}${reqPath}`;
    return await fetch(url, { ...reqOpts, headers });
  };

  const close = async () => {
    server.closeAllConnections?.();
    server.close();
    await queue.stop();
    db.close();
  };

  return {
    db,
    registry,
    queue,
    pubsub,
    audit,
    search,
    notifications,
    emailSender,
    tenancy,
    i18n,
    jwtSecret,
    createToken,
    request,
    close
  };
}
