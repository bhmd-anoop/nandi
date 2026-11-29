import assert from 'node:assert';
import { createDatabaseAdapter } from '../core/storage/factory.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🐂 NANDI Framework — Running Phase 03 Storage Factory Tests...\n');

// -------------------------------------------------------------
// Test 1: SQLite Connection Resolution
// -------------------------------------------------------------
console.log('▶ [1/3] Testing SQLite Adapter Resolution...');
const inMemAdapter = await createDatabaseAdapter(':memory:');
assert.ok(inMemAdapter instanceof SQLiteAdapter, 'Must instantiate SQLiteAdapter for :memory:');

const fileAdapter = await createDatabaseAdapter('sqlite://./data/custom.db');
assert.ok(fileAdapter instanceof SQLiteAdapter, 'Must instantiate SQLiteAdapter for sqlite://');
console.log('  ✅ SQLite adapter correctly resolved for :memory: and file paths.\n');

// -------------------------------------------------------------
// Test 2: PostgreSQL Dynamic Driver Detection
// -------------------------------------------------------------
console.log('▶ [2/3] Testing PostgreSQL Driver Detection & Resolution...');
let pgAvailable = false;
try {
  await import('pg');
  pgAvailable = true;
} catch {
  pgAvailable = false;
}

if (pgAvailable) {
  const pgAdapter = await createDatabaseAdapter('postgres://user:pass@localhost:5432/nandi_test');
  const { PostgresAdapter } = await import('../core/storage/postgres.js');
  assert.ok(pgAdapter instanceof PostgresAdapter, 'Must instantiate PostgresAdapter when pg driver is available');
  console.log('  ✅ PostgreSQL adapter correctly resolved (pg driver available in environment).\n');
} else {
  let caughtPgDriverError = false;
  try {
    await createDatabaseAdapter('postgres://user:pass@localhost:5432/nandi_test');
  } catch (err: any) {
    assert.ok(err instanceof NandiDiagnosticError);
    assert.strictEqual(err.code, 'E_STORAGE_MISSING_DRIVER');
    assert.strictEqual(err.category, 'CONFIG');
    assert.ok(err.suggestion.includes('npm install pg'));
    caughtPgDriverError = true;
  }
  assert.ok(caughtPgDriverError, 'Must emit E_STORAGE_MISSING_DRIVER when pg is not installed');
  console.log('  ✅ PostgreSQL scheme detected and guided user to install optional pg driver.\n');
}

// -------------------------------------------------------------
// Test 3: Unsupported Connection Scheme
// -------------------------------------------------------------
console.log('▶ [3/3] Testing Unsupported Dialect Rejection...');
let caughtUnsupported = false;
try {
  await createDatabaseAdapter('mongodb://localhost:27017/mydb');
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_STORAGE_UNSUPPORTED_DIALECT');
  assert.strictEqual(err.category, 'CONFIG');
  caughtUnsupported = true;
}

assert.ok(caughtUnsupported, 'Must reject unsupported scheme with E_STORAGE_UNSUPPORTED_DIALECT');
console.log('  ✅ Unsupported dialect rejected with valid options listed.\n');

console.log('🎉 ALL PHASE 03 STORAGE FACTORY TESTS PASSED!\n');
