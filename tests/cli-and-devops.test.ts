import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createTestApp } from '../core/testing/harness.js';
import { createModule, createEntity, seedEntity, backupDatabase, restoreDatabase } from '../core/cli/commands.js';
import { validateEntityFile } from '../core/cli/validate.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import type { EntitySpec } from '../core/schema/types.js';

async function runCliAndDevopsTests() {
  console.log('🐂 NANDI Framework — Running Phase 14 CLI, Testing Harness & DevOps Tests...\n');

  // =========================================================================
  // 1. Integrated Testing Harness Verification
  // =========================================================================
  console.log('▶ [1/4] Testing Integrated Testing Harness (createTestApp)...');

  const testEntitySpec: EntitySpec = {
    entity: 'Task',
    label: 'Todo Task',
    module: 'productivity',
    table_name: 'prod_tasks',
    fields: [
      { key: 'title', label: 'Task Title', type: 'string', required: true },
      { key: 'completed', label: 'Completed', type: 'boolean', default: false }
    ]
  };

  const app = await createTestApp({ entities: [testEntitySpec] });
  const token = app.createToken({ sub: 'test_dev', role: 'admin' });

  // 1. Create record via harness HTTP client
  const createRes = await app.request('/api/v1/task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Deploy Nandi to Production', completed: false }),
    token
  });
  assert.equal(createRes.status, 201);
  const createdJson = await createRes.json();
  assert.equal(createdJson.data.title, 'Deploy Nandi to Production');

  // 2. Query record
  const listRes = await app.request('/api/v1/task', { token });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.data.length, 1);

  await app.close();
  console.log('  ✅ Integrated test harness spun up in-memory app, executed requests, and closed cleanly.');

  // =========================================================================
  // 2. CLI Scaffolding & Entity Validation
  // =========================================================================
  console.log('\n▶ [2/4] Testing CLI Scaffolding & Validation Engine...');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nandi-test-cli-'));

  try {
    // 1. Scaffold module
    const modDir = createModule('logistics', tempDir);
    assert.ok(fs.existsSync(path.join(modDir, 'module.json')));
    const modManifest = JSON.parse(fs.readFileSync(path.join(modDir, 'module.json'), 'utf-8'));
    assert.equal(modManifest.name, 'logistics');

    // 2. Scaffold entity
    const entityPath = createEntity('logistics', 'Shipment', tempDir);
    assert.ok(fs.existsSync(entityPath));
    const entitySpec = JSON.parse(fs.readFileSync(entityPath, 'utf-8'));
    assert.equal(entitySpec.entity, 'Shipment');
    assert.equal(entitySpec.module, 'logistics');

    // 3. Validate entity using CLI validator
    const valResult = validateEntityFile(entityPath);
    assert.equal(valResult.valid, true);
    assert.equal(valResult.diagnostics.length, 0);

    console.log('  ✅ CLI module & entity scaffolding and validation verified.');

    // =========================================================================
    // 3. Seeding Engine
    // =========================================================================
    console.log('\n▶ [3/4] Testing Realistic Database Seeder...');

    const db = new SQLiteAdapter(':memory:');
    const compiledShipment = compileEntity(entitySpec);
    db.syncTable(compiledShipment);

    const insertedCount = await seedEntity(db, compiledShipment, 20);
    assert.equal(insertedCount, 20);

    const seededRows = db.findMany(compiledShipment);
    assert.equal(seededRows.length, 20);
    assert.ok(seededRows[0].name);

    console.log(`  ✅ Seeded ${insertedCount} realistic records across schema field types.`);

    // =========================================================================
    // 4. Database Backup & Disaster Recovery (Restore)
    // =========================================================================
    console.log('\n▶ [4/4] Testing Database Backup Snapshot & Disaster Recovery...');

    const backupFile = path.join(tempDir, 'backup-snapshot.json');
    const dumpedPath = await backupDatabase(db, backupFile);
    assert.ok(fs.existsSync(dumpedPath));

    // Clear database to simulate catastrophe
    await db.execute(`DELETE FROM "${compiledShipment.tableName}"`);
    const countAfterWipe = db.findMany(compiledShipment).length;
    assert.equal(countAfterWipe, 0, 'Database should be completely wiped');

    // Restore from backup
    const restoreStats = await restoreDatabase(db, backupFile);
    assert.equal(restoreStats.tablesRestored, 1);
    assert.equal(restoreStats.rowsRestored, 20);

    const rowsAfterRestore = db.findMany(compiledShipment);
    assert.equal(rowsAfterRestore.length, 20, 'All 20 records must be recovered');

    db.close();
    console.log('  ✅ Disaster recovery: 100% data restored from JSON backup snapshot.');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  console.log('\n🎉 ALL PHASE 14 DEVELOPER CLI & DEVOPS TESTS PASSED!\n');
  process.exit(0);
}

runCliAndDevopsTests().catch((err) => {
  console.error('\n❌ Phase 14 test failed:', err);
  process.exit(1);
});
