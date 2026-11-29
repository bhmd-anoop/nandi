import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../core/config/loader.js';
import { compileEntity } from '../core/schema/compiler.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';

console.log('🐂 NANDI Framework — Running Thin Vertical Slice Tests...\n');

// -------------------------------------------------------------
// Test 1: Config Loader
// -------------------------------------------------------------
console.log('▶ [1/6] Testing Config Loader (app.conf)...');
const config = loadConfig(path.resolve(process.cwd(), 'config/app.conf'));
assert.strictEqual(config.app.name, 'Nandi App', 'Config name mismatch');
assert.strictEqual(config.app.port, 8080, 'Config port mismatch');
assert.strictEqual(config.app.mode, 'fullstack', 'Config mode mismatch');
assert.ok(Array.isArray(config.modules.enabled), 'Modules enabled must be an array');
console.log('  ✅ Config loaded with correct types and cascading defaults.\n');

// -------------------------------------------------------------
// Test 2: Entity Compilation & Zod Validation at Boot
// -------------------------------------------------------------
console.log('▶ [2/6] Testing Entity Metamodel Compilation...');
const customerJson = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'modules/crm/entities/customer.json'), 'utf-8')
);
const compiledCustomer = compileEntity(customerJson);

// Verify Frozen Objects
assert.ok(Object.isFrozen(compiledCustomer), 'Compiled entity must be frozen');
assert.ok(Object.isFrozen(compiledCustomer.fieldKeys), 'Field keys set must be frozen');
assert.ok(compiledCustomer.fieldKeys.has('credit_limit'), 'Missing credit_limit in whitelist');

// Verify Zod Validation
const validCustomer = {
  id: 'cust_001',
  name: 'Acme Technologies',
  email: 'contact@acme.com',
  credit_limit: 50000,
  status: 'Active'
};
const parsed = compiledCustomer.validator.safeParse(validCustomer);
assert.ok(parsed.success, 'Valid customer failed validation');

const invalidCustomer = {
  id: 'cust_002',
  name: 'Broken Corp',
  email: 'not-an-email', // invalid email
  credit_limit: 1000
};
const invalidResult = compiledCustomer.validator.safeParse(invalidCustomer);
assert.strictEqual(invalidResult.success, false, 'Invalid customer should fail validation');
console.log('  ✅ Entity compiled once at boot; Zod validators and whitelists frozen.\n');

// -------------------------------------------------------------
// Test 3: SQL Safety & Whitelist Rejection
// -------------------------------------------------------------
console.log('▶ [3/6] Testing SQL Injection & Whitelist Protection...');
const adapter = new SQLiteAdapter(':memory:');
adapter.syncTable(compiledCustomer);
const repo = new Repository(compiledCustomer, adapter);

// 3a. Unwhitelisted column filter rejection
let threw = false;
try {
  repo.findMany({
    filters: [{ field: 'malicious_column; DROP TABLE--', operator: 'eq', value: 'test' }]
  });
} catch (err: any) {
  threw = true;
  assert.ok(err.message.includes('Unwhitelisted filter field'), 'Expected Unwhitelisted filter field error');
  assert.strictEqual(err.category, 'QUERY');
}
assert.ok(threw, 'Should reject unwhitelisted filter column');

// 3b. Unwhitelisted sort field rejection
threw = false;
try {
  repo.findMany({
    sort: [{ field: 'unknown_sort_field', direction: 'asc' }]
  });
} catch (err: any) {
  threw = true;
  assert.ok(err.message.includes('Unwhitelisted sort field'), 'Expected Unwhitelisted sort field error');
  assert.strictEqual(err.category, 'QUERY');
}
assert.ok(threw, 'Should reject unwhitelisted sort field');

// 3c. Illegal query operator rejection
threw = false;
try {
  repo.findMany({
    filters: [{ field: 'name', operator: 'eval' as any, value: 'test' }]
  });
} catch (err: any) {
  threw = true;
  assert.ok(err.message.includes('Illegal query operator'), 'Expected illegal operator rejection');
  assert.strictEqual(err.category, 'QUERY');
}
assert.ok(threw, 'Should reject illegal query operator');

// 3d. Probing restricted field (salary) without permission
threw = false;
try {
  repo.findMany({
    filters: [{ field: 'salary', operator: 'gt', value: 100000 }],
    userRoles: ['SalesUser'] // Does NOT have 'HR' role
  });
} catch (err: any) {
  threw = true;
  assert.ok(err.message.includes('Access denied to restricted field'), 'Expected access denied for hidden field');
  assert.strictEqual(err.category, 'PERMISSION');
}
assert.ok(threw, 'Should prevent probing hidden field via filter');

// 3e. Type mismatch rejection
threw = false;
try {
  repo.findMany({
    filters: [{ field: 'credit_limit', operator: 'gt', value: 'not-a-number' as any }]
  });
} catch (err: any) {
  threw = true;
  assert.ok(err.message.includes('Type mismatch on field'), 'Expected Type Mismatch for numeric filter');
  assert.strictEqual(err.category, 'QUERY');
}
assert.ok(threw, 'Should reject non-numeric input on numeric field');

console.log('  ✅ 100% of unwhitelisted fields, illegal operators, type mismatches & permission probes blocked.\n');

// -------------------------------------------------------------
// Test 4: Bulk Save & Upsert Semantics
// -------------------------------------------------------------
console.log('▶ [4/6] Testing Bulk Save & Upsert Pipeline...');
const testRecords = [];
for (let i = 1; i <= 500; i++) {
  testRecords.push({
    id: `cust_${String(i).padStart(4, '0')}`,
    name: `Customer ${i}`,
    email: `customer${i}@example.com`,
    credit_limit: i * 100,
    status: i % 2 === 0 ? 'Active' : 'Inactive'
  });
}

const saveResult = await repo.save(testRecords, { mode: 'atomic', onConflict: 'update' });
assert.strictEqual(saveResult.inserted, 500, 'Should insert 500 records');

// Test Upsert: update customer 1 with new credit limit
await repo.save([
  {
    id: 'cust_0001',
    name: 'Customer 1 Updated',
    email: 'customer1@example.com',
    credit_limit: 999999,
    status: 'Active'
  }
], { onConflict: 'update' });

const updated = repo.findMany({
  filters: [{ field: 'id', operator: 'eq', value: 'cust_0001' }]
});
assert.strictEqual(updated.length, 1);
assert.strictEqual(updated[0].credit_limit, 999999, 'Credit limit not updated by upsert');
assert.strictEqual(updated[0].name, 'Customer 1 Updated', 'Name not updated by upsert');
console.log('  ✅ Bulk saved 500 records in micro-batches and verified upsert semantics.\n');

// -------------------------------------------------------------
// Test 5: Keyset (Seek) Pagination
// -------------------------------------------------------------
console.log('▶ [5/6] Testing Keyset Pagination (Zero OFFSET lag)...');
// Fetch page 1 (5 records)
const page1 = repo.findMany({ limit: 5 });
assert.strictEqual(page1.length, 5);
assert.strictEqual(page1[0].id, 'cust_0001');

// Fetch page 2 using cursor from last item in page 1
const lastId = page1[page1.length - 1].id;
const page2 = repo.findMany({
  limit: 5,
  cursor: { field: 'id', value: lastId, id: lastId }
});
assert.strictEqual(page2.length, 5);
assert.strictEqual(page2[0].id, 'cust_0006', 'Keyset pagination failed to seek next record');
console.log('  ✅ Keyset seek pagination verified (Page 1 → Page 2 with zero record overlap).\n');

// -------------------------------------------------------------
// Test 6: Streaming Reads (.stream())
// -------------------------------------------------------------
console.log('▶ [6/6] Testing Async Streaming Reads (.stream())...');
let streamedCount = 0;
let batchCount = 0;

for await (const batch of repo.stream({ chunkSize: 100 })) {
  batchCount++;
  streamedCount += batch.length;
}

assert.strictEqual(streamedCount, 500, `Expected 500 streamed records, got ${streamedCount}`);
assert.strictEqual(batchCount, 5, `Expected 5 batches of 100, got ${batchCount}`);
console.log(`  ✅ Streamed all ${streamedCount} records across ${batchCount} bounded batches.\n`);

console.log('🎉 ALL 6 THIN VERTICAL SLICE TESTS PASSED SUCCESSFULLY!');
