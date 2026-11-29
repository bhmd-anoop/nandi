import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { ReportEngine } from '../core/reports/engine.js';
import type { ReportSpec } from '../core/reports/types.js';
import { createServer } from '../core/server/http.js';

async function runReportEngineTests() {
  console.log('📊 NANDI Framework — Running Declarative Reports Engine Tests...\n');

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const bloodBagEntity = compileEntity({
    entity: 'BloodBag',
    label: 'Blood Bag Unit',
    module: 'blood_bank',
    table_name: 'blood_bags',
    fields: [
      { key: 'blood_group', label: 'Blood Group', type: 'string', required: true },
      { key: 'component_type', label: 'Component Type', type: 'string', required: true },
      { key: 'volume_ml', label: 'Volume (ml)', type: 'number', required: true },
      { key: 'status', label: 'Inventory Status', type: 'string' }
    ]
  });

  db.syncTable(bloodBagEntity);
  registry.register(bloodBagEntity);

  const repo = registry.getRepository('BloodBag')!;

  // Seed sample inventory records
  await repo.save({ blood_group: 'A+', component_type: 'PRBC', volume_ml: 300, status: 'Available' });
  await repo.save({ blood_group: 'A+', component_type: 'PRBC', volume_ml: 300, status: 'Available' });
  await repo.save({ blood_group: 'A+', component_type: 'FFP', volume_ml: 200, status: 'Available' });
  await repo.save({ blood_group: 'O+', component_type: 'PRBC', volume_ml: 300, status: 'Available' });
  await repo.save({ blood_group: 'O+', component_type: 'Platelets', volume_ml: 50, status: 'Available' });

  const reportEngine = new ReportEngine(db, registry);

  // =========================================================================
  // 1. Register & Execute Declarative Aggregation Report
  // =========================================================================
  console.log('▶ [1/3] Testing Report Registration & Grouped Aggregations...');
  const inventoryReport: ReportSpec = {
    name: 'inventory_summary',
    label: 'Blood Component Inventory by Group',
    module: 'blood_bank',
    entity: 'BloodBag',
    dimensions: [
      { field: 'blood_group', label: 'Blood Group' },
      { field: 'component_type', label: 'Component' }
    ],
    metrics: [
      { field: '*', aggregate: 'count', as: 'unit_count', label: 'Total Units', format: 'number' },
      { field: 'volume_ml', aggregate: 'sum', as: 'total_volume', label: 'Total Volume (ml)', format: 'number' }
    ],
    filters: [
      { field: 'status', operator: 'eq', value: 'Available' }
    ],
    sort: { field: 'blood_group', direction: 'ASC' }
  };

  reportEngine.registerReport(inventoryReport);

  const result = await reportEngine.execute('inventory_summary');
  assert.equal(result.report_name, 'inventory_summary');
  assert.equal(result.columns.length, 4); // 2 dimensions + 2 metrics
  assert.ok(result.rows.length >= 3);

  // Verify A+ PRBC row has 2 units and 600ml
  const aPrbc = result.rows.find(r => r.blood_group === 'A+' && r.component_type === 'PRBC');
  assert.ok(aPrbc !== undefined);
  assert.equal(aPrbc.unit_count, 2);
  assert.equal(aPrbc.total_volume, 600);

  // Verify totals calculation
  assert.equal(result.totals.unit_count, 5);
  assert.equal(result.totals.total_volume, 1150);
  console.log('  ✅ Grouped aggregations computed with exact sums & record totals.');

  // =========================================================================
  // 2. CSV Export Formatting
  // =========================================================================
  console.log('\n▶ [2/3] Testing CSV Report Export with TOTAL Row...');
  const csv = reportEngine.exportCsv(result);
  assert.ok(csv.includes('"Blood Group","Component","Total Units","Total Volume (ml)"'));
  assert.ok(csv.includes('"A+","PRBC","2","600"'));
  assert.ok(csv.includes('"TOTAL","","5","1150"'));
  console.log('  ✅ RFC-4180 compliant CSV generated with column headers and summary row.');

  // =========================================================================
  // 3. Live HTTP API Endpoints: GET /api/v1/reports & /csv
  // =========================================================================
  console.log('\n▶ [3/3] Testing Live HTTP Report Endpoints...');
  const server = createServer({ registry, reportEngine, mode: 'api', port: 0, apiKeys: ['test-admin-key'] });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;

  // List reports
  const listRes = await fetch(`http://127.0.0.1:${port}/api/v1/reports`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.reports.length, 1);
  assert.equal(listJson.reports[0].name, 'inventory_summary');

  // Execute report via JSON
  const execRes = await fetch(`http://127.0.0.1:${port}/api/v1/reports/inventory_summary`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(execRes.status, 200);
  const execJson = await execRes.json();
  assert.equal(execJson.status, 'success');
  assert.equal(execJson.data.totals.unit_count, 5);

  // Download report via CSV
  const csvRes = await fetch(`http://127.0.0.1:${port}/api/v1/reports/inventory_summary/csv`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get('content-type')?.includes('text/csv'));
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('"TOTAL","","5","1150"'));

  server.closeAllConnections?.();
  server.close();
  db.close();

  console.log('  ✅ HTTP report metadata, JSON execution, and CSV downloads verified.');
  console.log('\n🎉 ALL DECLARATIVE REPORTS ENGINE TESTS PASSED!\n');
  process.exit(0);
}

runReportEngineTests().catch(err => {
  console.error('\n❌ Reports engine test failed:', err);
  process.exit(1);
});
