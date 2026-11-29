import assert from 'node:assert';
import http from 'node:http';
import { hashPassword, verifyPassword, generateSecureKey } from '../core/auth/crypto.js';
import { signJwt, verifyJwt } from '../core/auth/token.js';
import { RateLimiter } from '../core/auth/rate-limiter.js';
import { createServer } from '../core/server/http.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { EntitySpec } from '../core/schema/types.js';

console.log('🐂 NANDI Framework — Running Phase 06 Auth, Security & RBAC Tests...\n');

// -------------------------------------------------------------
// Test 1: Native Scrypt Password Hashing & Key Generation
// -------------------------------------------------------------
console.log('▶ [1/5] Testing Native Scrypt Password Hashing & Verification...');
const password = 'CorrectHorseBatteryStaple123!';
const hash = hashPassword(password);
assert.ok(hash.includes(':'), 'Hash must contain salt:key delimiter');
assert.ok(verifyPassword(password, hash), 'Must verify valid password');
assert.strictEqual(verifyPassword('WrongPassword', hash), false, 'Must reject invalid password');

const apiKey = generateSecureKey('nandi_live');
assert.ok(apiKey.startsWith('nandi_live_'), 'Generated API key must match expected format');
console.log('  ✅ Password hashing, timing-safe verification, and secure keys verified.\n');

// -------------------------------------------------------------
// Test 2: JWT Signing, Decoding & Tamper Resistance
// -------------------------------------------------------------
console.log('▶ [2/5] Testing JWT Lifecycle & Anti-Tamper Verification...');
const jwtSecret = 'nandi-test-secret-32-chars-long-key!';
const token = signJwt({ sub: 'user_100', role: 'Staff', email: 'staff@nandi.dev' }, jwtSecret, 3600);
const decoded = verifyJwt(token, jwtSecret);
assert.strictEqual(decoded.sub, 'user_100');
assert.strictEqual(decoded.role, 'Staff');

// Tamper verification
const parts = token.split('.');
const tamperedPayload = Buffer.from(JSON.stringify({ sub: 'user_100', role: 'admin' })).toString('base64url');
const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

let caughtTamper = false;
try {
  verifyJwt(tamperedToken, jwtSecret);
} catch (err: any) {
  assert.strictEqual(err.code, 'E_AUTH_TOKEN_INVALID_SIGNATURE');
  caughtTamper = true;
}
assert.ok(caughtTamper, 'Must reject tampered token signature');

// Expired token test
const expiredToken = signJwt({ sub: 'user_old', role: 'Staff' }, jwtSecret, -10); // Expired 10s ago
let caughtExpired = false;
try {
  verifyJwt(expiredToken, jwtSecret);
} catch (err: any) {
  assert.strictEqual(err.code, 'E_AUTH_TOKEN_EXPIRED');
  caughtExpired = true;
}
assert.ok(caughtExpired, 'Must reject expired token');
console.log('  ✅ JWT encoding, signature tampering resistance, and expiration verified.\n');

// -------------------------------------------------------------
// Test 3: Sliding-Window Rate Limiter & Brute-Force Guard
// -------------------------------------------------------------
console.log('▶ [3/5] Testing Sliding-Window Rate Limiter...');
const limiter = new RateLimiter(3, 1000); // 3 attempts per 1s
const ip = '192.168.1.50';

assert.strictEqual(limiter.check(ip, 3, 1000).allowed, true);
assert.strictEqual(limiter.check(ip, 3, 1000).allowed, true);
assert.strictEqual(limiter.check(ip, 3, 1000).allowed, true);
const blocked = limiter.check(ip, 3, 1000);
assert.strictEqual(blocked.allowed, false, '4th request must be blocked');
assert.ok(blocked.resetMs > 0);
limiter.destroy();
console.log('  ✅ Sliding-window rate limiter blocked excess attempts with reset timer.\n');

// -------------------------------------------------------------
// Test 4: Live HTTP Server Auth & Login Endpoint
// -------------------------------------------------------------
console.log('▶ [4/5] Testing Login, Token Refresh & WhoAmI Endpoint...');

const adminPassHash = hashPassword('AdminPass123!');
const salesPassHash = hashPassword('SalesPass123!');

const users = [
  { id: 'usr_admin', email: 'admin@corp.com', passwordHash: adminPassHash, role: 'admin', name: 'Super Admin' },
  { id: 'usr_sales1', email: 'sales1@corp.com', passwordHash: salesPassHash, role: 'SalesUser', name: 'Alice Sales' },
  { id: 'usr_sales2', email: 'sales2@corp.com', passwordHash: salesPassHash, role: 'SalesUser', name: 'Bob Sales' },
  { id: 'usr_mgr', email: 'manager@corp.com', passwordHash: adminPassHash, role: 'Manager', name: 'Carol Manager' }
];

const adapter = new SQLiteAdapter(':memory:');
const registry = new EntityRegistry(adapter);

// Deal Entity with Level 2 permissions, Level 4 field restrictions, and Level 5 RLS
const dealSpec: EntitySpec = {
  entity: 'Deal',
  label: 'Sales Deal',
  module: 'crm',
  table_name: 'deals',
  permissions: {
    read: ['SalesUser', 'Manager'],
    create: ['SalesUser', 'Manager'],
    update: ['Manager'],
    delete: ['admin']
  },
  settings: {
    rls: {
      owner_field: 'user_id',
      bypass_roles: ['admin', 'Manager']
    }
  } as any,
  fields: [
    { key: 'title', label: 'Deal Title', type: 'string', required: true },
    { key: 'amount', label: 'Deal Amount', type: 'currency', required: true },
    { key: 'commission', label: 'Commission', type: 'currency', visible_to: ['Manager', 'admin'] },
    { key: 'is_approved', label: 'Approved', type: 'boolean', default: false, editable_by: ['Manager', 'admin'] },
    { key: 'user_id', label: 'Owner ID', type: 'string' }
  ]
};

registry.register(dealSpec);

const server = createServer({
  registry,
  jwtSecret,
  users,
  apiKeys: ['m2m_super_key_999'],
  mode: 'api'
});

await new Promise<void>((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve());
});

const address = server.address() as any;
const baseUrl = `http://127.0.0.1:${address.port}`;

async function request(path: string, options: { method?: string; body?: any; token?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (options.token) {
      headers['Authorization'] = `Bearer ${options.token}`;
    }

    const req = http.request(url, { method: options.method || 'GET', headers }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        let parsed: any;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
        resolve({ status: res.statusCode || 200, body: parsed });
      });
    });

    req.on('error', reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

try {
  // Test invalid login
  const badLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'sales1@corp.com', password: 'WrongPassword' }
  });
  assert.strictEqual(badLogin.status, 401);
  assert.strictEqual(badLogin.body.code, 'E_AUTH_INVALID_CREDENTIALS');

  // Test valid login
  const sales1Login = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'sales1@corp.com', password: 'SalesPass123!' }
  });
  assert.strictEqual(sales1Login.status, 200);
  const sales1Token = sales1Login.body.access_token;
  assert.ok(sales1Token);
  assert.strictEqual(sales1Login.body.user.role, 'SalesUser');

  // Test /api/v1/auth/me
  const whoami = await request('/api/v1/auth/me', { token: sales1Token });
  assert.strictEqual(whoami.status, 200);
  assert.strictEqual(whoami.body.user.id, 'usr_sales1');

  // Login as Manager
  const mgrLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'manager@corp.com', password: 'AdminPass123!' }
  });
  const mgrToken = mgrLogin.body.access_token;

  // Login as Sales2
  const sales2Login = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email: 'sales2@corp.com', password: 'SalesPass123!' }
  });
  const sales2Token = sales2Login.body.access_token;

  console.log('  ✅ Authentication login, JWT issuance, and /auth/me verified.\n');

  // -------------------------------------------------------------
  // Test 5: 5-Level RBAC, Field Visibility & Row-Level Security
  // -------------------------------------------------------------
  console.log('▶ [5/5] Testing 5-Level RBAC, Anti-Mass Assignment & Row-Level Security...');

  // Anonymous caller tries to read Deal -> Denied (Level 2)
  const anonRead = await request('/api/v1/deals');
  assert.strictEqual(anonRead.status, 403, 'Anonymous caller must be denied on restricted entity');
  assert.strictEqual(anonRead.body.code, 'E_PERMISSION_DENIED');

  // Sales1 creates Deal 1 (with attempt to self-approve via mass assignment)
  const createDeal1 = await request('/api/v1/deals', {
    method: 'POST',
    token: sales1Token,
    body: {
      title: 'Acme Big Deal',
      amount: 50000,
      commission: 5000,
      is_approved: true // SalesUser is NOT allowed to edit is_approved (Anti-Mass Assignment)
    }
  });

  assert.strictEqual(createDeal1.status, 201);
  const deal1 = createDeal1.body.data;
  assert.strictEqual(deal1.title, 'Acme Big Deal');
  assert.strictEqual(deal1.is_approved, false, 'Anti-mass assignment must strip unauthorized is_approved');
  assert.strictEqual(deal1.commission, undefined, 'Field visibility must hide commission from SalesUser');

  // Sales2 creates Deal 2
  const createDeal2 = await request('/api/v1/deals', {
    method: 'POST',
    token: sales2Token,
    body: {
      title: 'Beta Small Deal',
      amount: 15000
    }
  });
  assert.strictEqual(createDeal2.status, 201);
  const deal2 = createDeal2.body.data;

  // Row-Level Security Test (Level 5):
  // Sales1 queries /api/v1/deals -> MUST ONLY SEE DEAL 1
  const sales1Deals = await request('/api/v1/deals', { token: sales1Token });
  assert.strictEqual(sales1Deals.status, 200);
  assert.strictEqual(sales1Deals.body.data.length, 1);
  assert.strictEqual(sales1Deals.body.data[0].id, deal1.id);

  // Sales2 queries /api/v1/deals -> MUST ONLY SEE DEAL 2
  const sales2Deals = await request('/api/v1/deals', { token: sales2Token });
  assert.strictEqual(sales2Deals.status, 200);
  assert.strictEqual(sales2Deals.body.data.length, 1);
  assert.strictEqual(sales2Deals.body.data[0].id, deal2.id);

  // Anti-IDOR Test (Level 5):
  // Sales2 tries to GET Deal 1 (owned by Sales1) by direct ID
  const idorAttack = await request(`/api/v1/deals/${deal1.id}`, { token: sales2Token });
  assert.strictEqual(idorAttack.status, 403, 'Cross-user IDOR access must be blocked with 403');
  assert.strictEqual(idorAttack.body.code, 'E_IDOR_VIOLATION');

  // Manager queries /api/v1/deals -> SEES ALL DEALS and SEES COMMISSION (Level 4 & 5)
  const mgrDeals = await request('/api/v1/deals', { token: mgrToken });
  assert.strictEqual(mgrDeals.status, 200);
  assert.strictEqual(mgrDeals.body.data.length, 2, 'Manager bypasses RLS and sees all deals');
  assert.ok(mgrDeals.body.data[0].commission !== undefined, 'Manager can view commission field');

  // Manager approves Deal 1 (Allowed by editable_by)
  const mgrApprove = await request(`/api/v1/deals/${deal1.id}`, {
    method: 'PUT',
    token: mgrToken,
    body: { is_approved: true }
  });
  assert.strictEqual(mgrApprove.status, 200);
  assert.strictEqual(mgrApprove.body.data.is_approved, true, 'Manager can update is_approved');

  // Sales1 tries to DELETE Deal 1 -> Denied (only admin can delete)
  const salesDelete = await request(`/api/v1/deals/${deal1.id}`, {
    method: 'DELETE',
    token: sales1Token
  });
  assert.strictEqual(salesDelete.status, 403);
  assert.strictEqual(salesDelete.body.code, 'E_PERMISSION_DENIED');

  // API Key (Machine-to-Machine) Admin bypasses and deletes Deal 1
  const m2mDelete = await request(`/api/v1/deals/${deal1.id}?force=true`, {
    method: 'DELETE',
    headers: { 'X-Nandi-API-Key': 'm2m_super_key_999' }
  });
  assert.strictEqual(m2mDelete.status, 200);
  assert.strictEqual(m2mDelete.body.purged, true);

  console.log('  ✅ 5-Level RBAC, anti-mass assignment, anti-IDOR, and field stripping verified.\n');

  console.log('🎉 ALL PHASE 06 AUTH, SECURITY & RBAC TESTS PASSED!\n');
} finally {
  server.close();
}
