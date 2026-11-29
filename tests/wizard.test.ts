import { test } from 'node:test';
import assert from 'node:assert';
import { createServer } from '../core/server/http.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import path from 'node:path';
import fs from 'node:fs';

test('NANDI Guided Quickstart Setup Wizard Test Suite', async (t) => {
  const confPath = path.resolve('config/app.conf');
  const originalConf = fs.existsSync(confPath) ? fs.readFileSync(confPath, 'utf-8') : null;

  const dbPath = path.resolve('data/test-wizard.db');
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  const initialDb = new SQLiteAdapter(dbPath);
  const registry = new EntityRegistry(initialDb);

  const server = createServer({ registry, mode: 'fullstack' });
  const testPort = 8995;

  await new Promise<void>((resolve) => server.listen(testPort, () => resolve()));
  const baseUrl = `http://localhost:${testPort}`;

  async function req(method: string, p: string, body?: any) {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }

  // 1. POST /api/v1/system/wizard/complete
  await t.test('1. POST /api/v1/system/wizard/complete configures infrastructure and admin credentials on a clean canvas', async () => {
    const res = await req('POST', '/api/v1/system/wizard/complete', {
      app: { name: 'My Custom App', port: 8080, mode: 'fullstack', env: 'development' },
      i18n: { default_currency: 'INR', default_timezone: 'Asia/Kolkata' },
      plugins: ['cache', 'prometheus', 'merkle_audit', 'tenancy'],
      database: { url: `sqlite://${dbPath}` },
      sms: { provider: 'mock', sender_id: 'MYAPP' },
      payments: { provider: 'mock' },
      admin: { name: 'Lead Architect', email: 'architect@customapp.io', password: 'secure_password_9901' }
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.status, 'success');
    assert.match(res.json.message, /completed successfully/);

    // Verify app.conf contains configured plugins
    if (fs.existsSync(confPath)) {
      const confText = fs.readFileSync(confPath, 'utf-8');
      assert.ok(confText.includes('plugins') || confText.includes('cache'), 'Conf must record selected plugins');
    }

    // Verify admin can immediately log in with the credentials set during the wizard
    const loginRes = await req('POST', '/api/v1/auth/login', {
      email: 'architect@customapp.io',
      password: 'secure_password_9901'
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginRes.json.access_token, 'Must return JWT access token');
    assert.strictEqual(loginRes.json.user.email, 'architect@customapp.io');
    assert.strictEqual(loginRes.json.user.role, 'admin');

    // Verify clean canvas: zero pre-packaged entities forced on developer
    const entities = registry.getAllEntities();
    assert.strictEqual(entities.length, 0, 'Clean canvas must have zero forced pre-packaged entities');

    // Verify wizard is locked after first run (Attack 10.10)
    const secondRun = await req('POST', '/api/v1/system/wizard/complete', {
      admin: { name: 'Attacker', email: 'attacker@evil.com', password: 'pwned' }
    });
    assert.strictEqual(secondRun.status, 403, 'Setup wizard must reject subsequent takeover attempts');
    assert.strictEqual(secondRun.json.code, 'E_WIZARD_LOCKED');
  });

  // Clean up
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  if (originalConf !== null) fs.writeFileSync(confPath, originalConf, 'utf-8');
});
