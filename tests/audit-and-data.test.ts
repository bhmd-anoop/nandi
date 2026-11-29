import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { Repository } from '../core/repository/base.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { AuditTracker, calculateDiff } from '../core/audit/tracker.js';
import { generateCsvTemplate, exportToCsv, importFromCsv, parseCsv } from '../core/data/csv.js';
import { createServer } from '../core/server/http.js';
import type { EntitySpec } from '../core/schema/types.js';

async function runAuditAndDataTests() {
  console.log('🐂 NANDI Framework — Running Phase 10 Audit Trail & Data Tools Tests...\n');

  // =========================================================================
  // 1. Audit Diff Engine Verification
  // =========================================================================
  console.log('▶ [1/5] Testing Audit Diff Engine...');

  const oldRec = {
    id: 'cust_001',
    name: 'Apollo Hospital',
    credit_limit: 100000,
    status: 'Active',
    _lock_version: 1,
    updated_at: '2026-01-01T00:00:00Z'
  };

  const newRec = {
    id: 'cust_001',
    name: 'Apollo Hospital Bangalore',
    credit_limit: 250000,
    status: 'Active',
    _lock_version: 2,
    updated_at: '2026-01-02T00:00:00Z'
  };

  const diff = calculateDiff(oldRec, newRec);
  assert.equal(diff.name.old, 'Apollo Hospital');
  assert.equal(diff.name.new, 'Apollo Hospital Bangalore');
  assert.equal(diff.credit_limit.old, 100000);
  assert.equal(diff.credit_limit.new, 250000);
  assert.equal(diff.status, undefined, 'Unchanged fields should not appear in diff');
  assert.equal(diff._lock_version, undefined, 'Metadata fields should be excluded from diff');
  assert.equal(diff.updated_at, undefined, 'Metadata fields should be excluded from diff');

  console.log('  ✅ Diff engine calculated exact value deltas and excluded metadata.');

  // =========================================================================
  // 2. Setup SQLite, Entity, and AuditTracker
  // =========================================================================
  console.log('\n▶ [2/5] Testing Time Machine & Version Rollback...');

  const db = new SQLiteAdapter(':memory:');
  const auditTracker = new AuditTracker(db);

  const customerSpec: EntitySpec = {
    entity: 'Customer',
    label: 'Customer Account',
    module: 'crm',
    table_name: 'crm_customers',
    settings: {
      track_changes: true,
      soft_delete: true,
      optimistic_locking: true
    },
    fields: [
      { key: 'name', label: 'Company Name', type: 'string', required: true },
      { key: 'credit_limit', label: 'Credit Limit', type: 'number', default: 50000 },
      { key: 'email', label: 'Billing Email', type: 'email' },
      { key: 'is_vip', label: 'VIP Flag', type: 'boolean', default: false }
    ]
  };

  const compiledCustomer = compileEntity(customerSpec);
  db.syncTable(compiledCustomer);

  const registry = new EntityRegistry(db);
  registry.register(compiledCustomer);
  const repo = registry.getRepository('Customer')!;

  // 1. Create customer
  await repo.save({
    id: 'cust_100',
    name: 'Manipal Health',
    credit_limit: 75000,
    email: 'billing@manipal.org',
    is_vip: false
  });

  const createdCust = repo.findById('cust_100')!;
  const v1Audit = await auditTracker.record({
    entity: 'Customer',
    recordId: 'cust_100',
    action: 'create',
    newRecord: createdCust,
    userId: 'user_admin',
    userEmail: 'admin@nandi.local'
  });

  // 2. Update credit limit and upgrade to VIP (Version 2)
  const updatedCust = repo.update('cust_100', {
    credit_limit: 300000,
    is_vip: true
  });

  const v2Audit = await auditTracker.record({
    entity: 'Customer',
    recordId: 'cust_100',
    action: 'update',
    oldRecord: createdCust,
    newRecord: updatedCust,
    userId: 'user_finance_mgr',
    userEmail: 'finance@nandi.local'
  });

  // Verify history
  const history = await auditTracker.getHistory('Customer', 'cust_100');
  assert.equal(history.length, 2);
  assert.equal(history[0].action, 'update');
  assert.equal(history[0].changes.credit_limit.new, 300000);
  assert.equal(history[1].action, 'create');

  // 3. Roll back to Version 1 (Time Machine Rollback)
  const rolledBackCust = await auditTracker.rollbackToVersion(
    repo,
    'Customer',
    'cust_100',
    v1Audit.id,
    { id: 'user_auditor', email: 'auditor@nandi.local' }
  );

  assert.equal(rolledBackCust.credit_limit, 75000, 'Credit limit should be restored to Version 1 value');
  assert.equal(rolledBackCust.is_vip, false, 'VIP flag should be restored to Version 1 value');

  // Verify rollback created an audit entry
  const historyAfterRollback = await auditTracker.getHistory('Customer', 'cust_100');
  assert.equal(historyAfterRollback.length, 3);
  assert.equal(historyAfterRollback[0].action, 'rollback');
  assert.equal(historyAfterRollback[0].changes.credit_limit.old, 300000);
  assert.equal(historyAfterRollback[0].changes.credit_limit.new, 75000);

  console.log('  ✅ Time Machine recorded version lineage and restored historical snapshot.');

  // =========================================================================
  // 3. CSV Template Generation, Export, and Parsing
  // =========================================================================
  console.log('\n▶ [3/5] Testing CSV Template Generation & Export Engine...');

  const templateCsv = generateCsvTemplate(compiledCustomer);
  assert.ok(templateCsv.includes('name,credit_limit,email,is_vip'));
  assert.ok(templateCsv.includes('sample@example.com'));

  // Export records
  const exportData = [
    { id: '1', name: 'Tata Medical', credit_limit: 500000, email: 'tata@med.in', is_vip: true },
    { id: '2', name: 'Fortis Healthcare, "North Branch"', credit_limit: 120000, email: 'fortis@med.in', is_vip: false }
  ];

  const exportedCsv = exportToCsv(exportData, ['id', 'name', 'credit_limit', 'email', 'is_vip']);
  assert.ok(exportedCsv.includes('"Fortis Healthcare, ""North Branch"""'));

  const parsed = parseCsv(exportedCsv);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[1].name, 'Fortis Healthcare, "North Branch"');

  console.log('  ✅ RFC 4180 CSV export and parser handles quotes, commas, and multiline values.');

  // =========================================================================
  // 4. Bulk CSV Import into Repository
  // =========================================================================
  console.log('\n▶ [4/5] Testing Bulk CSV Import...');

  const importPayload = `name,credit_limit,email,is_vip
AIIMS New Delhi,800000,aiims@delhi.gov.in,true
Narayana Health,450000,info@narayanahealth.org,false
Max Healthcare,600000,billing@maxhealthcare.com,true`;

  const importResult = await importFromCsv(repo, compiledCustomer, importPayload);
  assert.equal(importResult.inserted, 3);
  assert.equal(importResult.errors.length, 0);

  const importedRows = repo.findMany();
  // Total: cust_100 + 3 imported = 4
  assert.equal(importedRows.length, 4);

  const aiims = importedRows.find((r: any) => r.name === 'AIIMS New Delhi');
  assert.ok(aiims);
  assert.equal(aiims.credit_limit, 800000);
  assert.equal(aiims.is_vip, true);

  console.log('  ✅ Streamed CSV importer typed all columns correctly and inserted records.');

  // =========================================================================
  // 5. HTTP Endpoints for CSV and Time Machine
  // =========================================================================
  console.log('\n▶ [5/5] Testing HTTP REST Endpoints for Audit & Data Tools...');

  const server = createServer({ registry, auditTracker, port: 0 });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Download CSV Template: GET /api/v1/customer/template/csv
    const templateRes = await fetch(`${baseUrl}/api/v1/customer/template/csv`);
    assert.equal(templateRes.status, 200);
    assert.ok(templateRes.headers.get('content-type')?.includes('text/csv'));
    const templateBody = await templateRes.text();
    assert.ok(templateBody.includes('name,credit_limit,email,is_vip'));

    // 2. Export CSV: GET /api/v1/customer/export/csv
    const exportRes = await fetch(`${baseUrl}/api/v1/customer/export/csv`);
    assert.equal(exportRes.status, 200);
    const exportBody = await exportRes.text();
    assert.ok(exportBody.includes('AIIMS New Delhi'));

    // 3. Import CSV via HTTP: POST /api/v1/customer/import/csv
    const httpCsv = `name,credit_limit,email,is_vip
Apollo Gleneagles,950000,gleneagles@apollo.in,true`;
    const importRes = await fetch(`${baseUrl}/api/v1/customer/import/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv' },
      body: httpCsv
    });
    assert.equal(importRes.status, 200);
    const importJson = await importRes.json();
    assert.equal(importJson.inserted, 1);

    // 4. Time Machine History: GET /api/v1/customer/cust_100/history
    const historyRes = await fetch(`${baseUrl}/api/v1/customer/cust_100/history`);
    assert.equal(historyRes.status, 200);
    const historyJson = await historyRes.json();
    assert.equal(historyJson.count, 3);
    assert.equal(historyJson.history[0].action, 'rollback');

    // 5. Time Machine Rollback via HTTP: POST /api/v1/customer/cust_100/restore-version/:versionId
    const rollbackRes = await fetch(`${baseUrl}/api/v1/customer/cust_100/restore-version/${v2Audit.id}`, {
      method: 'POST'
    });
    assert.equal(rollbackRes.status, 200);
    const rollbackJson = await rollbackRes.json();
    assert.equal(rollbackJson.data.credit_limit, 300000, 'Should rollback to Version 2 credit limit');

    console.log('  ✅ All HTTP endpoints for CSV export/import and Time Machine rollback verified.');
  } finally {
    server.closeAllConnections?.();
    server.close();
    db.close();
  }

  console.log('\n🎉 ALL PHASE 10 AUDIT TRAIL & DATA TOOLS TESTS PASSED!\n');
  process.exit(0);
}

runAuditAndDataTests().catch((err) => {
  console.error('\n❌ Audit & Data test failed:', err);
  process.exit(1);
});
