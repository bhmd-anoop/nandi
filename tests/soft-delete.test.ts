import assert from 'node:assert';
import { compileEntity } from '../core/schema/compiler.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import { EntitySpec } from '../core/schema/types.js';

console.log('🐂 NANDI Framework — Running Soft Delete & Partial Unique Index Tests...\n');

// In-memory test SQLite adapter
const adapter = new SQLiteAdapter(':memory:');

const memberSpec: EntitySpec = {
  entity: 'Member',
  label: 'Member',
  module: 'crm',
  table_name: 'tab_members',
  version: '1.0.0',
  settings: {
    soft_delete: true
  },
  fields: [
    { key: 'id', label: 'ID', type: 'string', required: true, unique: true },
    { key: 'name', label: 'Name', type: 'string', required: true, searchable: true },
    { key: 'email', label: 'Email', type: 'email', required: true, unique: true },
    { key: 'tier', label: 'Tier', type: 'string', default: 'standard' }
  ]
};

const compiledMember = compileEntity(memberSpec);
adapter.syncTable(compiledMember);
const repo = new Repository(compiledMember, adapter);

// -------------------------------------------------------------
// Test 1: Schema Table Verification (Columns & Partial Index)
// -------------------------------------------------------------
console.log('▶ [1/6] Verifying Table Schema & Partial Unique Index...');
const tableInfo = adapter.getRawDb().prepare("PRAGMA table_info('tab_members');").all() as any[];
const colNames = tableInfo.map(c => c.name);

assert.ok(colNames.includes('deleted_at'), 'Missing deleted_at column in tab_members');
assert.ok(colNames.includes('deleted_by'), 'Missing deleted_by column in tab_members');
assert.ok(colNames.includes('created_at'), 'Missing created_at column');
assert.ok(colNames.includes('updated_at'), 'Missing updated_at column');

const indexList = adapter.getRawDb().prepare("PRAGMA index_list('tab_members');").all() as any[];
const hasPartialUniq = indexList.some((idx: any) => idx.unique === 1 && idx.partial === 1);
assert.ok(hasPartialUniq, 'Must have partial unique index where deleted_at IS NULL');
console.log('  ✅ Schema created with deleted_at/deleted_by and partial unique index.\n');

// -------------------------------------------------------------
// Test 2: Ingest Initial Records & Verify Standard Queries
// -------------------------------------------------------------
console.log('▶ [2/6] Ingesting initial records and verifying queries...');
await repo.save([
  { id: 'mem_001', name: 'Arjun Verma', email: 'arjun@example.com', tier: 'gold' },
  { id: 'mem_002', name: 'Priya Sharma', email: 'priya@example.com', tier: 'platinum' },
  { id: 'mem_003', name: 'Kavita Rao', email: 'kavita@example.com', tier: 'standard' }
]);

const initialRecords = repo.findMany();
assert.strictEqual(initialRecords.length, 3, 'Expected 3 records');
const foundMem1 = repo.findById('mem_001');
assert.strictEqual(foundMem1?.name, 'Arjun Verma');
console.log('  ✅ Ingestion and findById successful.\n');

// -------------------------------------------------------------
// Test 3: Soft Delete Record & Default Exclusion
// -------------------------------------------------------------
console.log('▶ [3/6] Testing Soft Delete & Automatic Query Exclusion...');
const deleted = repo.delete('mem_001', { userId: 'admin_usr' });
assert.strictEqual(deleted, true, 'Soft delete should return true');

// Verify default findMany excludes deleted record
const activeRecords = repo.findMany();
assert.strictEqual(activeRecords.length, 2, 'Active records must exclude soft-deleted record');
assert.ok(!activeRecords.some(r => r.id === 'mem_001'), 'mem_001 must not be in active records');

// Verify default findById returns null
const deletedFind = repo.findById('mem_001');
assert.strictEqual(deletedFind, null, 'findById without includeDeleted should return null');

// Verify findById with includeDeleted returns record with audit info
const deletedAudit = repo.findById('mem_001', { includeDeleted: true });
assert.ok(deletedAudit !== null, 'findById with includeDeleted must return record');
assert.ok(deletedAudit.deleted_at !== null, 'deleted_at must be populated');
assert.strictEqual(deletedAudit.deleted_by, 'admin_usr', 'deleted_by must match userId');
console.log('  ✅ Soft delete successfully hid record and set deleted_at / deleted_by.\n');

// -------------------------------------------------------------
// Test 4: Recycle Bin & Filter Options (onlyDeleted / includeDeleted)
// -------------------------------------------------------------
console.log('▶ [4/6] Testing Recycle Bin queries (onlyDeleted / includeDeleted)...');
const recycleBin = repo.findMany({ onlyDeleted: true });
assert.strictEqual(recycleBin.length, 1, 'Recycle bin should have exactly 1 record');
assert.strictEqual(recycleBin[0].id, 'mem_001');

const allRecords = repo.findMany({ includeDeleted: true });
assert.strictEqual(allRecords.length, 3, 'includeDeleted should return all 3 records');
console.log('  ✅ Recycle bin and audit filters work as expected.\n');

// -------------------------------------------------------------
// Test 5: Partial Unique Index — Re-inserting Unique Value
// -------------------------------------------------------------
console.log('▶ [5/6] Testing Partial Unique Index (Re-registering soft-deleted email)...');
// Arjun was mem_001 with arjun@example.com (now soft deleted).
// A new customer registers with the same email arjun@example.com as mem_004.
// With naive UNIQUE(email), this fails! With PARTIAL INDEX (WHERE deleted_at IS NULL), this SUCCEEDS!
await repo.save({
  id: 'mem_004',
  name: 'Arjun Verma Re-registered',
  email: 'arjun@example.com',
  tier: 'gold'
});

const activeArjun = repo.findMany({ filters: [{ field: 'email', operator: 'eq', value: 'arjun@example.com' }] });
assert.strictEqual(activeArjun.length, 1, 'Should find only 1 active record with arjun@example.com');
assert.strictEqual(activeArjun[0].id, 'mem_004');

// Attempting to insert a duplicate active email (priya@example.com) MUST FAIL
assert.throws(() => {
  adapter.getRawDb().prepare(
    "INSERT INTO tab_members (id, name, email, tier) VALUES ('mem_999', 'Priya Duplicate', 'priya@example.com', 'standard');"
  ).run();
}, /UNIQUE constraint failed/, 'Duplicate active email must trigger UNIQUE constraint');
console.log('  ✅ Partial unique index allows re-registration while preventing active duplicates.\n');

// -------------------------------------------------------------
// Test 6: Restore from Recycle Bin & Hard Delete (Purge)
// -------------------------------------------------------------
console.log('▶ [6/6] Testing Restore & Hard Delete (Purge)...');
// Soft delete mem_002
repo.delete('mem_002', { userId: 'admin_usr' });
assert.strictEqual(repo.findById('mem_002'), null);

// Restore mem_002
const restored = repo.restore('mem_002');
assert.strictEqual(restored, true, 'Restore should return true');
const mem2Restored = repo.findById('mem_002');
assert.ok(mem2Restored !== null, 'mem_002 must be visible after restore');
assert.strictEqual(mem2Restored.deleted_at, null, 'deleted_at must be reset to null');

// Hard Delete mem_003 (force: true)
const hardDeleted = repo.delete('mem_003', { force: true });
assert.strictEqual(hardDeleted, true, 'Hard delete should return true');
const hardDeletedFind = repo.findById('mem_003', { includeDeleted: true });
assert.strictEqual(hardDeletedFind, null, 'mem_003 must be completely purged from database');

console.log('  ✅ Restore and Hard Delete (Purge) successfully verified.\n');

console.log('🎉 ALL SOFT-DELETE & PURGE TESTS PASSED!\n');
