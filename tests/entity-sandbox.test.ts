import assert from 'node:assert';
import { testEntity } from '../core/schema/sandbox.js';

console.log('🧪 Testing NANDI "Test Entity Before Finalizing" (n8n-style Dry Run)...\n');

// -------------------------------------------------------------
// Test 1: Successful Dry-Run with Sample Mock Data
// -------------------------------------------------------------
console.log('▶ [1/3] Testing valid draft entity with mock record...');
const draftCustomerSpec: any = {
  entity: 'Supplier',
  label: 'Supplier',
  module: 'inventory',
  table_name: 'suppliers',
  fields: [
    { key: 'name', label: 'Supplier Name', type: 'string', required: true, searchable: true },
    { key: 'contact_email', label: 'Contact Email', type: 'email', required: true },
    { key: 'rating', label: 'Vendor Rating', type: 'number', default: 5 }
  ]
};

const mockRecord = {
  name: 'Acme Global Supplies',
  contact_email: 'procurement@acme.com',
  rating: 4
};

const report = await testEntity({
  spec: draftCustomerSpec,
  sampleRecord: mockRecord,
  filePath: 'modules/inventory/entities/supplier.json'
});

assert.strictEqual(report.status, 'passed', 'Draft entity test should pass');
assert.strictEqual(report.entity, 'Supplier');
assert.ok(report.generatedDDL.includes('CREATE TABLE "suppliers"'), 'DDL was not generated');
assert.ok(report.sampleValidation?.valid, 'Sample validation should succeed');
assert.strictEqual(report.dryRunDB?.success, true, 'Dry-run database insertion should succeed');
assert.strictEqual(report.dryRunDB?.autoRollback, true, 'Dry-run must auto-rollback (zero DB footprint)');

console.log('  --- Generated DDL Preview ---');
console.log(`  ${report.generatedDDL}`);
console.log('  --- Dry-Run Sandbox Output ---');
console.log('  Inserted in sandbox:', report.dryRunDB?.insertedRecord);
console.log('  ✅ Entity passed sandbox test! DDL preview and dry-run verified.\n');

// -------------------------------------------------------------
// Test 2: Broken Entity Schema (Catching typo before saving)
// -------------------------------------------------------------
console.log('▶ [2/3] Testing draft entity with broken schema type ("phne")...');
const brokenSpec: any = {
  entity: 'Supplier',
  label: 'Supplier',
  module: 'inventory',
  table_name: 'suppliers',
  fields: [
    { key: 'phone', label: 'Phone', type: 'phne' } // Typo!
  ]
};

const failReport = await testEntity({
  spec: brokenSpec,
  filePath: 'modules/inventory/entities/supplier.json'
});

assert.strictEqual(failReport.status, 'failed');
assert.ok(failReport.diagnostics && failReport.diagnostics.length > 0);
assert.strictEqual(failReport.diagnostics[0].suggestion, 'Did you mean: "phone"?');
console.log('  ✅ Caught schema error before finalizing:');
console.log(failReport.diagnostics[0].formatTerminal());

// -------------------------------------------------------------
// Test 3: Valid Entity + Invalid Sample Record Data
// -------------------------------------------------------------
console.log('▶ [3/3] Testing draft entity with invalid sample data...');
const invalidDataReport = await testEntity({
  spec: draftCustomerSpec,
  sampleRecord: {
    name: 'Invalid Vendor',
    contact_email: 'not-an-email-address' // Bad email
  }
});

assert.strictEqual(invalidDataReport.status, 'failed');
assert.strictEqual(invalidDataReport.sampleValidation?.valid, false);
console.log('  ✅ Caught invalid mock data before finalizing:');
console.log('  Sample validation errors:', invalidDataReport.sampleValidation?.errors);

console.log('\n🎉 ALL "TEST ENTITY BEFORE FINALIZING" TESTS PASSED!\n');
