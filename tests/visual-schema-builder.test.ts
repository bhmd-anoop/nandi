import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { EntityRegistry } from '../core/registry/entity.js';
import { createServer } from '../core/server/http.js';

async function runVisualSchemaBuilderTests() {
  console.log('🛠️ NANDI Framework — Running Visual Schema Builder & No-Code UI Tests...\n');

  const db = new SQLiteAdapter(':memory:');
  const registry = new EntityRegistry(db);

  const server = createServer({ registry, mode: 'fullstack', port: 0, apiKeys: ['test-admin-key'] });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;

  // =========================================================================
  // 1. Create Entity Visually via POST /api/v1/system/create-entity
  // =========================================================================
  console.log('▶ [1/3] Testing Visual Entity Creation via UI API (No CLI required)...');
  const newEntitySpec = {
    entity: 'HospitalBed',
    label: 'Hospital Bed',
    module: 'hospital',
    table_name: 'hospital_beds',
    settings: {
      soft_delete: true,
      optimistic_locking: true
    },
    fields: [
      { key: 'bed_number', label: 'Bed Number', type: 'string', required: true, unique: true },
      { key: 'ward', label: 'Ward Name', type: 'select', options: ['ICU', 'General', 'Emergency'], default: 'General' },
      { key: 'daily_rate', label: 'Daily Rate (₹)', type: 'currency', required: true },
      { key: 'is_occupied', label: 'Occupied Flag', type: 'boolean', default: false }
    ]
  };

  const createRes = await fetch(`http://127.0.0.1:${port}/api/v1/system/create-entity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Nandi-API-Key': 'test-admin-key' },
    body: JSON.stringify({ spec: newEntitySpec })
  });

  assert.equal(createRes.status, 201);
  const createJson = await createRes.json();
  assert.equal(createJson.status, 'success');
  assert.equal(createJson.entity.entity, 'HospitalBed');

  // Verify entity is registered live without server restart
  const registered = registry.getEntity('HospitalBed');
  assert.ok(registered !== undefined);
  assert.equal(registered.spec.table_name, 'hospital_beds');

  // Verify Auto-CRUD endpoints work immediately on the visually created entity
  const addRecordRes = await fetch(`http://127.0.0.1:${port}/api/v1/hospitalbed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Nandi-API-Key': 'test-admin-key' },
    body: JSON.stringify({
      bed_number: 'BED-ICU-01',
      ward: 'ICU',
      daily_rate: 2500.00,
      is_occupied: true
    })
  });
  assert.equal(addRecordRes.status, 201);
  const addRecordJson = await addRecordRes.json();
  assert.equal(addRecordJson.data.bed_number, 'BED-ICU-01');

  console.log('  ✅ Entity created visually, DB table synced, and REST APIs activated immediately.');

  // =========================================================================
  // 2. Database Backup Snapshot via UI: GET /api/v1/system/backup
  // =========================================================================
  console.log('\n▶ [2/3] Testing Database Snapshot Backup from UI...');
  const backupRes = await fetch(`http://127.0.0.1:${port}/api/v1/system/backup`, {
    headers: { 'X-Nandi-API-Key': 'test-admin-key' }
  });
  assert.equal(backupRes.status, 200);
  assert.ok(backupRes.headers.get('content-type')?.includes('application/json'));
  const backupJson = await backupRes.json();
  assert.equal(backupJson.framework, 'NANDI');
  assert.ok(backupJson.tables['hospital_beds'] !== undefined);
  assert.equal(backupJson.tables['hospital_beds'].length, 1);
  assert.equal(backupJson.tables['hospital_beds'][0].bed_number, 'BED-ICU-01');
  console.log('  ✅ Full database snapshot exported with table records and metadata.');

  // =========================================================================
  // 3. Database Restore Snapshot via UI: POST /api/v1/system/restore
  // =========================================================================
  console.log('\n▶ [3/3] Testing Database Snapshot Restore from UI...');
  // Modify table in memory to test restore
  await db.execute('DELETE FROM hospital_beds');
  const countBefore = await db.query('SELECT COUNT(*) as cnt FROM hospital_beds');
  assert.equal(countBefore[0].cnt, 0);

  // Restore from the backup snapshot
  const restoreRes = await fetch(`http://127.0.0.1:${port}/api/v1/system/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Nandi-API-Key': 'test-admin-key' },
    body: JSON.stringify(backupJson)
  });
  assert.equal(restoreRes.status, 200);
  const restoreJson = await restoreRes.json();
  assert.equal(restoreJson.status, 'success');
  assert.equal(restoreJson.rowsRestored, 1);

  const countAfter = await db.query('SELECT COUNT(*) as cnt FROM hospital_beds');
  assert.equal(countAfter[0].cnt, 1);
  console.log('  ✅ Database restored completely from uploaded JSON snapshot.');

  server.closeAllConnections?.();
  server.close();
  db.close();

  console.log('\n🎉 ALL VISUAL SCHEMA BUILDER & NO-CODE UI TESTS PASSED!\n');
  process.exit(0);
}

runVisualSchemaBuilderTests().catch(err => {
  console.error('\n❌ Visual schema builder test failed:', err);
  process.exit(1);
});
