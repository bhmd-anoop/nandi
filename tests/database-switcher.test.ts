import { test } from 'node:test';
import assert from 'node:assert';
import { createServer } from '../core/server/http.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import path from 'node:path';
import fs from 'node:fs';

test('NANDI Database Switcher & UI API Tests', async (t) => {
  const confPath = path.resolve('config/app.conf');
  const originalConf = fs.existsSync(confPath) ? fs.readFileSync(confPath, 'utf-8') : null;

  const dbPath = path.resolve('data/test-switch.db');
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  const initialDb = new SQLiteAdapter(dbPath);
  const registry = new EntityRegistry(initialDb);

  // Register sample test entity
  const sampleSpec = {
    entity: 'InventoryItem',
    table_name: 'inventory_items',
    label: 'Inventory Item',
    module: 'inventory',
    fields: [
      { key: 'sku', label: 'SKU', type: 'string' as const, required: true },
      { key: 'quantity', label: 'Quantity', type: 'number' as const }
    ]
  };
  const compiled = compileEntity(sampleSpec);
  initialDb.syncTable(compiled);
  const repo = registry.register(compiled);
  await repo.save({ sku: 'TEST-001', quantity: 50 });

  const server = createServer({ registry, mode: 'fullstack', apiKeys: ['test-admin-key-123'] });
  const testPort = 8993;

  await new Promise<void>((resolve) => server.listen(testPort, () => resolve()));
  const baseUrl = `http://localhost:${testPort}`;

  async function req(method: string, p: string, body?: any, auth = true) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth) headers['X-Nandi-API-Key'] = 'test-admin-key-123';
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }

  await t.test('1. GET /api/v1/system/database returns active dialect & connection status', async () => {
    const res = await req('GET', '/api/v1/system/database');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'success');
    assert.strictEqual(res.json.dialect, 'sqlite');
    assert.strictEqual(res.json.connected, true);
    assert.strictEqual(res.json.entitiesCount, 1);
  });

  await t.test('2. POST /api/v1/system/database/test tests valid SQLite URL and measures latency', async () => {
    const res = await req('POST', '/api/v1/system/database/test', {
      url: 'sqlite://./data/ping-test.db'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'success');
    assert.strictEqual(res.json.dialect, 'sqlite');
    assert.ok(typeof res.json.latencyMs === 'number');
  });

  await t.test('3. POST /api/v1/system/database/test returns friendly error for unsupported scheme', async () => {
    const res = await req('POST', '/api/v1/system/database/test', {
      url: 'oracle://user:pass@host/db'
    });
    assert.strictEqual(res.status, 400);
    assert.match(res.json.message, /Unsupported database URL scheme/);
  });

  await t.test('4. POST /api/v1/system/database/switch rejects unauthenticated callers and hot-swaps for admin', async () => {
    const newDbPath = path.resolve('data/new-switched.db');
    if (fs.existsSync(newDbPath)) fs.unlinkSync(newDbPath);

    const unauthRes = await req('POST', '/api/v1/system/database/switch', {
      url: `sqlite://${newDbPath}`
    }, false);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated database switch must be rejected');

    const res = await req('POST', '/api/v1/system/database/switch', {
      url: `sqlite://${newDbPath}`,
      migrateData: true
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'success');
    assert.match(res.json.message, /switched to SQLITE/);

    // Verify registry now points to the new database and data was migrated
    const items = repo.findMany();
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].sku, 'TEST-001');
    assert.strictEqual(items[0].quantity, 50);

    // Clean up temporary database files
    if (fs.existsSync(newDbPath)) fs.unlinkSync(newDbPath);
  });

  // Clean up
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  if (fs.existsSync('data/ping-test.db')) fs.unlinkSync('data/ping-test.db');
  if (originalConf !== null) fs.writeFileSync(confPath, originalConf, 'utf-8');
});
