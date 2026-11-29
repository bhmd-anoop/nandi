import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { renderFieldInput, generateDynamicFormHtml, getFullAdminConsoleHtml } from '../core/ui/generator.js';
import { createServer } from '../core/server/http.js';
import type { EntitySpec, FieldSpec } from '../core/schema/types.js';

async function runAdminConsoleTests() {
  console.log('🐂 NANDI Framework — Running Phase 12 Admin Console UI Tests...\n');

  // =========================================================================
  // 1. Dynamic Form Builder Field Renderers
  // =========================================================================
  console.log('▶ [1/3] Testing Dynamic Form Control Generator Across Field Types...');

  const textField: FieldSpec = { key: 'notes', label: 'Internal Notes', type: 'text', required: true };
  const textHtml = renderFieldInput(textField, 'Sample note');
  assert.ok(textHtml.includes('<textarea name="notes"'));
  assert.ok(textHtml.includes('required'));
  assert.ok(textHtml.includes('Sample note'));

  const currencyField: FieldSpec = { key: 'salary', label: 'Annual Salary', type: 'currency' };
  const currencyHtml = renderFieldInput(currencyField, 1200000);
  assert.ok(currencyHtml.includes('currency-symbol'));
  assert.ok(currencyHtml.includes('step="0.01"'));
  assert.ok(currencyHtml.includes('1200000'));

  const booleanField: FieldSpec = { key: 'is_active', label: 'Active Status', type: 'boolean' };
  const booleanHtml = renderFieldInput(booleanField, true);
  assert.ok(booleanHtml.includes('type="checkbox"'));
  assert.ok(booleanHtml.includes('checked'));

  const selectField: FieldSpec = {
    key: 'priority',
    label: 'Ticket Priority',
    type: 'select',
    options: ['Low', 'Medium', 'High', 'Critical']
  };
  const selectHtml = renderFieldInput(selectField, 'High');
  assert.ok(selectHtml.includes('<select name="priority"'));
  assert.ok(selectHtml.includes('value="High" selected'));

  const conditionalField: FieldSpec = {
    key: 'rejection_reason',
    label: 'Reason for Rejection',
    type: 'string',
    show_if: 'status == "Rejected"'
  };
  const condHtml = renderFieldInput(conditionalField);
  assert.ok(condHtml.includes('data-show-if="status == &quot;Rejected&quot;"'));

  console.log('  ✅ Dynamic form controls rendered accurately with reactive conditional attributes.');

  // =========================================================================
  // 2. Setup SQLite & EntityRegistry for Admin Console HTML
  // =========================================================================
  console.log('\n▶ [2/3] Testing Full Admin Console SPA Generation...');

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const bloodDonorSpec: EntitySpec = {
    entity: 'Donor',
    label: 'Blood Donor',
    module: 'blood_bank',
    table_name: 'bb_donors',
    fields: [
      { key: 'full_name', label: 'Full Name', type: 'string', required: true },
      { key: 'blood_group', label: 'Blood Group', type: 'select', options: ['A+', 'O+', 'B+', 'AB+'] },
      { key: 'units_donated', label: 'Units Donated', type: 'number', default: 1 }
    ]
  };

  const compiledDonor = compileEntity(bloodDonorSpec);
  db.syncTable(compiledDonor);
  registry.register(compiledDonor);

  const dynamicForm = generateDynamicFormHtml(compiledDonor, { full_name: 'Suresh Kumar', blood_group: 'O+' });
  assert.ok(dynamicForm.includes('data-entity="Donor"'));
  assert.ok(dynamicForm.includes('Suresh Kumar'));

  const adminHtml = getFullAdminConsoleHtml(registry);
  assert.ok(adminHtml.includes('NANDI Admin Console'));
  assert.ok(adminHtml.includes('Blood Donor'));
  assert.ok(adminHtml.includes('blood_bank'));
  assert.ok(adminHtml.includes('connectWebSocket'));

  console.log('  ✅ Admin Console SPA generated with registered entities, modules, and data grid.');

  // =========================================================================
  // 3. HTTP Server UI Endpoints & Headless Mode Verification
  // =========================================================================
  console.log('\n▶ [3/3] Testing HTTP Server UI Routes & Headless Mode...');

  // Fullstack server (Serves UI)
  const fullstackServer = createServer({ registry, mode: 'fullstack', port: 0 });
  await new Promise<void>(resolve => fullstackServer.listen(0, resolve));
  const fullstackPort = (fullstackServer.address() as any).port;

  const adminRes = await fetch(`http://127.0.0.1:${fullstackPort}/admin`);
  assert.equal(adminRes.status, 200);
  assert.ok(adminRes.headers.get('content-type')?.includes('text/html'));
  const htmlBody = await adminRes.text();
  assert.ok(htmlBody.includes('NANDI Admin Console'));

  // Headless API Server (Skips UI)
  const headlessServer = createServer({ registry, mode: 'api', port: 0 });
  await new Promise<void>(resolve => headlessServer.listen(0, resolve));
  const headlessPort = (headlessServer.address() as any).port;

  const apiRes = await fetch(`http://127.0.0.1:${headlessPort}/admin`);
  assert.equal(apiRes.status, 200);
  assert.ok(apiRes.headers.get('content-type')?.includes('application/json'));
  const jsonBody = await apiRes.json();
  assert.equal(jsonBody.mode, 'api');
  assert.equal(jsonBody.name, 'NANDI Microkernel');

  fullstackServer.closeAllConnections?.();
  fullstackServer.close();
  headlessServer.closeAllConnections?.();
  headlessServer.close();
  db.close();

  console.log('  ✅ /admin route serves interactive UI in fullstack mode and headless JSON in API mode.');

  console.log('\n🎉 ALL PHASE 12 ADMIN CONSOLE UI TESTS PASSED!\n');
  process.exit(0);
}

runAdminConsoleTests().catch((err) => {
  console.error('\n❌ Admin Console test failed:', err);
  process.exit(1);
});
