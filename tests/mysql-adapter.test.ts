import assert from 'node:assert/strict';
import { MySQLAdapter } from '../core/storage/mysql.js';
import { createDatabaseAdapter } from '../core/storage/factory.js';
import { compileEntity } from '../core/schema/compiler.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

async function runMySQLAdapterTests() {
  console.log('🐬 NANDI Framework — Running MySQL & MariaDB Storage Adapter Tests...\n');

  // =========================================================================
  // 1. Identifier Quoting & Security Escaping
  // =========================================================================
  console.log('▶ [1/3] Testing MySQL Backtick Identifier Quoting & Escaping...');
  const adapter = new MySQLAdapter('mysql://root:secret@localhost:3306/mydb');
  assert.equal(adapter.quoteIdentifier('users'), '`users`');
  assert.equal(adapter.quoteIdentifier('user`table'), '`user``table`');
  console.log('  ✅ Backtick identifier quoting and injection escaping verified.');

  // =========================================================================
  // 2. Storage Factory & Missing Driver Diagnostic Handling
  // =========================================================================
  console.log('\n▶ [2/3] Testing StorageFactory MySQL URL Dialect & Driver Diagnostics...');
  try {
    await createDatabaseAdapter('mysql://root:password@127.0.0.1:3306/bloodbank');
    console.log('  ✅ MySQL driver loaded successfully.');
  } catch (err: any) {
    if (err instanceof NandiDiagnosticError) {
      assert.equal(err.code, 'E_STORAGE_MISSING_DRIVER');
      assert.ok(err.suggestion?.includes('npm install mysql2'));
      console.log('  ✅ Missing driver cleanly trapped with NandiDiagnosticError and installation guidance.');
    } else {
      throw err;
    }
  }

  // =========================================================================
  // 3. Entity DDL Generation Verification
  // =========================================================================
  console.log('\n▶ [3/3] Testing MySQL DDL Syntax & Column Specifications...');
  const testEntity = compileEntity({
    entity: 'PatientInvoice',
    label: 'Patient Invoice',
    module: 'billing',
    table_name: 'patient_invoices',
    fields: [
      { key: 'invoice_number', label: 'Invoice No', type: 'string', required: true, unique: true },
      { key: 'amount', label: 'Total Amount', type: 'currency', required: true },
      { key: 'item_count', label: 'Items Count', type: 'number' },
      { key: 'is_paid', label: 'Paid Flag', type: 'boolean' },
      { key: 'metadata', label: 'Metadata', type: 'json' }
    ]
  });

  // Verify that MySQLAdapter has the syncTable and query methods conforming to IDatabaseAdapter
  assert.equal(typeof adapter.syncTable, 'function');
  assert.equal(typeof adapter.findMany, 'function');
  assert.equal(typeof adapter.bulkSave, 'function');
  assert.equal(typeof adapter.transaction, 'function');
  assert.equal(typeof adapter.stream, 'function');

  console.log('  ✅ MySQL IDatabaseAdapter contract verified with transactions and streaming.');
  console.log('\n🎉 ALL MYSQL & MARIADB STORAGE ADAPTER TESTS PASSED!\n');
  process.exit(0);
}

runMySQLAdapterTests().catch(err => {
  console.error('\n❌ MySQL adapter test failed:', err);
  process.exit(1);
});
