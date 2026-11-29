import assert from 'node:assert';
import { compileEntity } from '../core/schema/compiler.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import { EntitySpec } from '../core/schema/types.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🐂 NANDI Framework — Running Transactions & Concurrency Locking Tests...\n');

const adapter = new SQLiteAdapter(':memory:');

const accountSpec: EntitySpec = {
  entity: 'Account',
  label: 'Account',
  module: 'banking',
  table_name: 'tab_accounts',
  settings: {
    optimistic_locking: true,
    soft_delete: true
  },
  fields: [
    { key: 'id', label: 'Account ID', type: 'string', required: true, unique: true },
    { key: 'owner', label: 'Owner Name', type: 'string', required: true },
    { key: 'balance', label: 'Balance', type: 'currency', required: true }
  ]
};

const ledgerSpec: EntitySpec = {
  entity: 'LedgerEntry',
  label: 'Ledger Entry',
  module: 'banking',
  table_name: 'tab_ledger_entries',
  fields: [
    { key: 'id', label: 'Entry ID', type: 'string', required: true, unique: true },
    { key: 'account_id', label: 'Account ID', type: 'string', required: true },
    { key: 'amount', label: 'Amount', type: 'currency', required: true }
  ]
};

const compiledAccount = compileEntity(accountSpec);
const compiledLedger = compileEntity(ledgerSpec);

adapter.syncTable(compiledAccount);
adapter.syncTable(compiledLedger);

const accountRepo = new Repository(compiledAccount, adapter);
const ledgerRepo = new Repository(compiledLedger, adapter);

// -------------------------------------------------------------
// Test 1: Optimistic Locking (_lock_version compare-and-swap)
// -------------------------------------------------------------
console.log('▶ [1/4] Testing Optimistic Locking & Concurrency Protection...');

await accountRepo.save({
  id: 'acc_101',
  owner: 'Vikram Mehta',
  balance: 50000
});

const acc = accountRepo.findById('acc_101') as any;
assert.strictEqual(acc.balance, 50000);
assert.strictEqual(acc._lock_version, 1, 'Initial _lock_version must be 1');

// Valid Update: User A has version 1 and updates balance to 60000
const updatedA = accountRepo.update('acc_101', { balance: 60000 }, { expectedVersion: 1 }) as any;
assert.strictEqual(updatedA.balance, 60000);
assert.strictEqual(updatedA._lock_version, 2, '_lock_version must increment to 2');

// Concurrency Conflict: User B tries to update using outdated version 1
let conflictCaught = false;
try {
  accountRepo.update('acc_101', { owner: 'Vikram M. (Edited)' }, { expectedVersion: 1 });
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError, 'Must throw NandiDiagnosticError');
  assert.strictEqual(err.code, 'E_CONCURRENCY_CONFLICT');
  assert.strictEqual(err.category, 'CONCURRENCY_CONFLICT');
  conflictCaught = true;
}

assert.ok(conflictCaught, 'Outdated version update MUST throw E_CONCURRENCY_CONFLICT');

// User B reloads, gets version 2, and updates successfully
const updatedB = accountRepo.update('acc_101', { owner: 'Vikram Mehta (Verified)' }, { expectedVersion: 2 }) as any;
assert.strictEqual(updatedB._lock_version, 3, '_lock_version must now be 3');
assert.strictEqual(updatedB.owner, 'Vikram Mehta (Verified)');
console.log('  ✅ Optimistic locking prevented lost update and incremented version cleanly.\n');

// -------------------------------------------------------------
// Test 2: Atomic Multi-Entity Transaction (Rollback on Error)
// -------------------------------------------------------------
console.log('▶ [2/4] Testing Atomic Multi-Entity Transaction (Rollback)...');

let txFailed = false;
try {
  await adapter.transaction(async (tx) => {
    const txAccountRepo = new Repository(compiledAccount, tx);
    const txLedgerRepo = new Repository(compiledLedger, tx);

    // Step 1: Create an account
    await txAccountRepo.save({
      id: 'acc_999',
      owner: 'Temporary Account',
      balance: 1000
    });

    // Step 2: Create a ledger entry
    await txLedgerRepo.save({
      id: 'led_999',
      account_id: 'acc_999',
      amount: 1000
    });

    // Step 3: Simulate catastrophic failure (e.g. business rule or network failure)
    throw new Error('Simulated payment gateway timeout');
  });
} catch (err: any) {
  assert.strictEqual(err.message, 'Simulated payment gateway timeout');
  txFailed = true;
}

assert.ok(txFailed, 'Transaction must throw and roll back');

// Verify neither acc_999 nor led_999 exist in database
const leakedAccount = accountRepo.findById('acc_999');
const leakedLedger = ledgerRepo.findById('led_999');
assert.strictEqual(leakedAccount, null, 'Account must not exist after rollback');
assert.strictEqual(leakedLedger, null, 'Ledger entry must not exist after rollback');
console.log('  ✅ Atomic rollback guaranteed zero partial writes or leaked records.\n');

// -------------------------------------------------------------
// Test 3: Successful Multi-Entity Transaction Commit
// -------------------------------------------------------------
console.log('▶ [3/4] Testing Successful Multi-Entity Transaction Commit...');

await adapter.transaction(async (tx) => {
  const txAccountRepo = new Repository(compiledAccount, tx);
  const txLedgerRepo = new Repository(compiledLedger, tx);

  await txAccountRepo.save({
    id: 'acc_202',
    owner: 'Ananya Sen',
    balance: 75000
  });

  await txLedgerRepo.save({
    id: 'led_202',
    account_id: 'acc_202',
    amount: 75000
  });
});

const committedAccount = accountRepo.findById('acc_202');
const committedLedger = ledgerRepo.findById('led_202');
assert.ok(committedAccount !== null, 'Committed account must exist');
assert.ok(committedLedger !== null, 'Committed ledger entry must exist');
console.log('  ✅ Atomic transaction committed multiple entities successfully.\n');

// -------------------------------------------------------------
// Test 4: Nested Transactions with Savepoint Rollback
// -------------------------------------------------------------
console.log('▶ [4/4] Testing Nested Transactions & Savepoint Rollback...');

await adapter.transaction(async (outerTx) => {
  const outerAccountRepo = new Repository(compiledAccount, outerTx);

  // Outer transaction creates parent account
  await outerAccountRepo.save({
    id: 'acc_303',
    owner: 'Parent Account',
    balance: 10000
  });

  // Inner nested transaction attempts an operation that fails
  try {
    await outerTx.transaction(async (innerTx) => {
      const innerLedgerRepo = new Repository(compiledLedger, innerTx);
      await innerLedgerRepo.save({
        id: 'led_fail',
        account_id: 'acc_303',
        amount: 99999
      });
      throw new Error('Nested failure in child step');
    });
  } catch {
    // Nested failure handled; outer transaction continues!
  }

  // Outer transaction finishes and commits
  outerAccountRepo.update('acc_303', { balance: 12000 });
});

// Parent account should exist, but failed child ledger entry should NOT exist
const parentAcc = accountRepo.findById('acc_303') as any;
const failedLedger = ledgerRepo.findById('led_fail');
assert.ok(parentAcc !== null, 'Parent account must be committed');
assert.strictEqual(parentAcc.balance, 12000);
assert.strictEqual(failedLedger, null, 'Failed nested child operation must be rolled back');
console.log('  ✅ Nested transaction rolled back savepoint without failing outer transaction.\n');

console.log('🎉 ALL TRANSACTIONS & CONCURRENCY LOCKING TESTS PASSED!\n');
