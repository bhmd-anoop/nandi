import assert from 'node:assert';
import http from 'node:http';
import { createServer } from '../core/server/http.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { EntitySpec } from '../core/schema/types.js';

console.log('🐂 NANDI Framework — Running Phase 05 Auto-CRUD REST API Tests...\n');

// -------------------------------------------------------------
// Setup Registry and Adapter
// -------------------------------------------------------------
const adapter = new SQLiteAdapter(':memory:');
const registry = new EntityRegistry(adapter);

const customerSpec: EntitySpec = {
  entity: 'Customer',
  label: 'Customer Account',
  module: 'crm',
  table_name: 'customers',
  fields: [
    { key: 'name', label: 'Company Name', type: 'string', required: true, searchable: true },
    { key: 'email', label: 'Contact Email', type: 'email', required: true, unique: true, searchable: true },
    { key: 'credit_limit', label: 'Credit Limit', type: 'currency', default: 1000 },
    { key: 'status', label: 'Account Status', type: 'select', options: ['Active', 'Suspended', 'Prospect'], default: 'Prospect' },
    { key: 'is_active', label: 'Is Active', type: 'boolean', default: true }
  ]
};

registry.register(customerSpec);

// Start server on dynamic port
const server = createServer({ registry, mode: 'api' });

await new Promise<void>((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve());
});

const address = server.address() as any;
const baseUrl = `http://127.0.0.1:${address.port}`;

async function request(path: string, options: { method?: string; body?: any; headers?: Record<string, string> } = {}): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      },
      (res) => {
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
      }
    );

    req.on('error', reject);
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

try {
  // -------------------------------------------------------------
  // Test 1: Health Check & OpenAPI 3.0 Documentation
  // -------------------------------------------------------------
  console.log('▶ [1/5] Testing Health Check and OpenAPI 3.0 Generation...');
  const healthRes = await request('/api/v1/health');
  assert.strictEqual(healthRes.status, 200);
  assert.strictEqual(healthRes.body.status, 'ok');
  assert.ok(healthRes.body.uptime >= 0);

  const openApiRes = await request('/api/v1/openapi.json');
  assert.strictEqual(openApiRes.status, 200);
  assert.strictEqual(openApiRes.body.openapi, '3.0.3');
  assert.ok(openApiRes.body.paths['/api/v1/customers']);
  assert.ok(openApiRes.body.components.schemas['Customer']);
  console.log('  ✅ Health check ok and OpenAPI 3.0 generated dynamically.\n');

  // -------------------------------------------------------------
  // Test 2: Auto-CRUD POST (Create) & Zod Validation
  // -------------------------------------------------------------
  console.log('▶ [2/5] Testing POST /api/v1/:entity (Create & Validation)...');

  // Invalid payload (invalid email)
  const invalidRes = await request('/api/v1/customers', {
    method: 'POST',
    body: { name: 'Acme Corp', email: 'invalid-email-address' }
  });
  assert.strictEqual(invalidRes.status, 400);
  assert.strictEqual(invalidRes.body.code, 'E_VALIDATION_ERROR');
  assert.ok(invalidRes.body.details.length > 0);

  // Valid payload 1
  const createRes1 = await request('/api/v1/customers', {
    method: 'POST',
    body: {
      name: 'Acme Global',
      email: 'sales@acme.com',
      credit_limit: 10000,
      status: 'Active'
    }
  });
  assert.strictEqual(createRes1.status, 201);
  assert.strictEqual(createRes1.body.status, 'success');
  const createdCustomer1 = createRes1.body.data;
  assert.ok(createdCustomer1.id);
  assert.strictEqual(createdCustomer1.name, 'Acme Global');
  assert.strictEqual(createdCustomer1._lock_version, 1);

  // Valid payload 2
  const createRes2 = await request('/api/v1/customers', {
    method: 'POST',
    body: {
      name: 'Beta Supplies',
      email: 'orders@beta.com',
      credit_limit: 2000,
      status: 'Prospect'
    }
  });
  assert.strictEqual(createRes2.status, 201);
  const createdCustomer2 = createRes2.body.data;
  console.log('  ✅ Validation caught bad input and created valid records.\n');

  // -------------------------------------------------------------
  // Test 3: GET (List, Filters, Sort, Search, FindById)
  // -------------------------------------------------------------
  console.log('▶ [3/5] Testing GET /api/v1/:entity (List, Filter, Sort, FindById)...');

  // List all
  const listRes = await request('/api/v1/customers');
  assert.strictEqual(listRes.status, 200);
  assert.strictEqual(listRes.body.data.length, 2);
  assert.strictEqual(listRes.body.meta.count, 2);

  // Filter with operator: ?credit_limit__gt=5000
  const filterRes = await request('/api/v1/customers?credit_limit__gt=5000');
  assert.strictEqual(filterRes.status, 200);
  assert.strictEqual(filterRes.body.data.length, 1);
  assert.strictEqual(filterRes.body.data[0].name, 'Acme Global');

  // Search
  const searchRes = await request('/api/v1/customers?search=Beta');
  assert.strictEqual(searchRes.status, 200);
  assert.strictEqual(searchRes.body.data.length, 1);
  assert.strictEqual(searchRes.body.data[0].name, 'Beta Supplies');

  // Sort descending by credit_limit
  const sortRes = await request('/api/v1/customers?sort=-credit_limit');
  assert.strictEqual(sortRes.status, 200);
  assert.strictEqual(sortRes.body.data[0].name, 'Acme Global');
  assert.strictEqual(sortRes.body.data[1].name, 'Beta Supplies');

  // Find by ID
  const findRes = await request(`/api/v1/customers/${createdCustomer1.id}`);
  assert.strictEqual(findRes.status, 200);
  assert.strictEqual(findRes.body.data.id, createdCustomer1.id);

  // Find non-existent ID
  const notFoundRes = await request('/api/v1/customers/non_existent_999');
  assert.strictEqual(notFoundRes.status, 404);
  assert.strictEqual(notFoundRes.body.code, 'E_RECORD_NOT_FOUND');
  console.log('  ✅ Advanced filtering, searching, sorting, and findById verified.\n');

  // -------------------------------------------------------------
  // Test 4: PUT/PATCH (Update) & Optimistic Locking CAS
  // -------------------------------------------------------------
  console.log('▶ [4/5] Testing PUT /api/v1/:entity/:id and Optimistic Locking...');

  // Successful update
  const updateRes = await request(`/api/v1/customers/${createdCustomer1.id}`, {
    method: 'PUT',
    body: { credit_limit: 15000, _lock_version: 1 }
  });
  assert.strictEqual(updateRes.status, 200);
  assert.strictEqual(updateRes.body.data.credit_limit, 15000);
  assert.strictEqual(updateRes.body.data._lock_version, 2);

  // Conflict update (stale lock version 1 when current is 2)
  const conflictRes = await request(`/api/v1/customers/${createdCustomer1.id}`, {
    method: 'PUT',
    body: { credit_limit: 20000, _lock_version: 1 }
  });
  assert.strictEqual(conflictRes.status, 409, 'Must return 409 Conflict on concurrency mismatch');
  assert.strictEqual(conflictRes.body.code, 'E_CONCURRENCY_CONFLICT');
  console.log('  ✅ Update succeeded and prevented stale lost updates with 409 Conflict.\n');

  // -------------------------------------------------------------
  // Test 5: DELETE, Recycle Bin Restore & Hard Purge
  // -------------------------------------------------------------
  console.log('▶ [5/5] Testing DELETE (Soft-Delete), Restore & Hard Purge...');

  // Soft delete
  const delRes = await request(`/api/v1/customers/${createdCustomer2.id}`, { method: 'DELETE' });
  assert.strictEqual(delRes.status, 200);
  assert.strictEqual(delRes.body.purged, false);

  // Normal query excludes deleted customer
  const afterDelList = await request('/api/v1/customers');
  assert.strictEqual(afterDelList.body.data.length, 1);
  assert.strictEqual(afterDelList.body.data[0].id, createdCustomer1.id);

  // Query with ?include_deleted=true includes deleted customer
  const withDeletedList = await request('/api/v1/customers?include_deleted=true');
  assert.strictEqual(withDeletedList.body.data.length, 2);

  // Restore from recycle bin
  const restoreRes = await request(`/api/v1/customers/${createdCustomer2.id}/restore`, { method: 'POST' });
  assert.strictEqual(restoreRes.status, 200);

  // Normal query includes restored customer again
  const afterRestoreList = await request('/api/v1/customers');
  assert.strictEqual(afterRestoreList.body.data.length, 2);

  // Hard Purge
  const purgeRes = await request(`/api/v1/customers/${createdCustomer2.id}?force=true`, { method: 'DELETE' });
  assert.strictEqual(purgeRes.status, 200);
  assert.strictEqual(purgeRes.body.purged, true);

  // Customer is permanently purged even with include_deleted=true
  const afterPurgeList = await request('/api/v1/customers?include_deleted=true');
  assert.strictEqual(afterPurgeList.body.data.length, 1);
  console.log('  ✅ Soft-delete, recycle bin query, restore, and hard purge all verified.\n');

  console.log('🎉 ALL PHASE 05 AUTO-CRUD REST API TESTS PASSED!\n');
} finally {
  server.close();
}
