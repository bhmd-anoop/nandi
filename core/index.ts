export * from './storage/adapter.js';
export * from './storage/sqlite.js';
export * from './storage/postgres.js';
export * from './storage/factory.js';
export * from './storage/migration-lock.js';
export * from './schema/types.js';
export * from './schema/compiler.js';
export * from './schema/sequence.js';
export * from './schema/formula.js';
export * from './schema/migrator.js';
export * from './schema/sandbox.js';
export * from './repository/base.js';
export * from './registry/entity.js';
export * from './math/decimal.js';
export * from './errors/diagnostic.js';
export * from './config/loader.js';
export * from './server/http.js';
export * from './server/query-parser.js';
export * from './server/openapi.js';
export * from './server/idempotency.js';
export * from './audit/tracker.js';
export * from './privacy/redaction.js';
export * from './auth/crypto.js';
export * from './auth/token.js';
export * from './auth/rbac.js';
export * from './auth/rate-limiter.js';
export * from './workflow/engine.js';
export * from './jobs/memory-queue.js';
export * from './notifications/outbox.js';
export * from './notifications/ssrf.js';
export * from './notifications/dispatcher.js';
export * from './realtime/pubsub.js';
export * from './search/engine.js';
export * from './tenancy/engine.js';
export * from './i18n/engine.js';
export * from './ui/generator.js';
export * from './storage/files.js';
export * from './storage/mysql.js';
export * from './server/multipart.js';
export * from './print/types.js';
export * from './print/engine.js';
export * from './reports/types.js';
export * from './reports/engine.js';
export * from './ai/mcp.js';
export * from './auth/otp.js';
export * from './payments/index.js';
export * from './barcode/index.js';
export * from './observability/index.js';
export * from './cache/index.js';

import { createServer } from './server/http.js';
import { TenancyEngine } from './tenancy/engine.js';
import { loadConfig } from './config/loader.js';
import { createDatabaseAdapter } from './storage/factory.js';
import { EntityRegistry } from './registry/entity.js';
import fs from 'node:fs';
import path from 'node:path';

// Only launch standalone daemon when directly executed from CLI
const isDirectRun = process.argv[1] && (
 process.argv[1].endsWith('core/index.ts') || 
 process.argv[1].endsWith('core/index.js')
);

if (isDirectRun) {
  (async () => {
    const config = loadConfig();
    const port = config.app.port || 8080;

    if (config.database.url.startsWith('sqlite://')) {
      const dbFile = config.database.url.replace('sqlite://', '');
      const dir = path.dirname(path.resolve(dbFile));
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }

    const adapter = await createDatabaseAdapter(config.database.url);
    const registry = new EntityRegistry(adapter);

    // Auto-discover and register entities from modules/*/entities/*.json
    const modulesDir = path.resolve(process.cwd(), 'modules');
    if (fs.existsSync(modulesDir)) {
      for (const modName of fs.readdirSync(modulesDir)) {
        const entitiesDir = path.join(modulesDir, modName, 'entities');
        if (!fs.existsSync(entitiesDir)) continue;
        for (const file of fs.readdirSync(entitiesDir)) {
          if (!file.endsWith('.json')) continue;
          try {
            const spec = JSON.parse(fs.readFileSync(path.join(entitiesDir, file), 'utf-8'));
            if (spec && spec.entity && spec.fields) {
              registry.register(spec);
            }
          } catch (err: any) {
            console.warn(`⚠️ Failed to load entity ${modName}/entities/${file}: ${err.message}`);
          }
        }
      }
    }

    const tenancyConf = (config as any).tenancy;
    const tenancy = tenancyConf?.enabled
      ? new TenancyEngine({
          mode: tenancyConf.mode || 'row_isolated',
          dbUrlTemplate:
            tenancyConf.mode === 'db_isolated' && config.database.url.startsWith('sqlite:')
              ? 'sqlite://./data/tenants/{tenantId}.db'
              : undefined
        })
      : undefined;

    const server = createServer({
      registry,
      mode: config.app.mode,
      jwtSecret: (config.auth as any)?.jwt_secret,
      tenancy
    });

    server.listen(port, () => {
      console.log('\n=============================================================');
      console.log('🐂 NANDI Framework is Running!');
      console.log('=============================================================');
      console.log(`📡 HTTP Server: http://localhost:${port}`);
      console.log(`🧪 Nandi Studio (UI): http://localhost:${port}/studio`);
      console.log(`🔌 OpenAPI Specs: http://localhost:${port}/api/v1/openapi.json`);
      console.log(`⚙️ Active Environment: ${config.app.env}`);
      console.log(`💾 Database Target: ${config.database.url}`);
      console.log(`📦 Registered Entities: ${registry.getAllEntities().length}`);
      console.log('=============================================================\n');
    });
  })();
}

