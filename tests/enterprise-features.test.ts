import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { compileEntity } from '../core/schema/compiler.js';
import { Repository } from '../core/repository/base.js';
import { AuditTracker } from '../core/audit/tracker.js';
import { metrics } from '../core/observability/metrics.js';
import { HealthChecker } from '../core/observability/health.js';
import { MemoryCacheStore, setCache } from '../core/cache/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('NANDI Enterprise Architecture Test Suite', async (t) => {
  const dbDir = path.resolve(__dirname, '../data');
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
  const dbPath = path.resolve(dbDir, 'test-enterprise.db');
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

  const db = new SQLiteAdapter(dbPath);
  const cache = new MemoryCacheStore();
  setCache(cache);

  await t.test('1. Prometheus Metrics: Collection and Exposition Format', () => {
    metrics.reset();
    metrics.recordHttpRequest('GET', '/api/v1/donors', 200, 24.5);
    metrics.recordHttpRequest('GET', '/api/v1/donors', 200, 18.2);
    metrics.recordHttpRequest('POST', '/api/v1/donors', 201, 45.0);
    metrics.recordHttpRequest('GET', '/api/v1/donors/550e8400-e29b-41d4-a716-446655440000', 200, 8.1);
    metrics.recordDbQuery('sqlite', 'SELECT', 3.2);

    const text = metrics.toPrometheusText();

    assert.ok(text.includes('# TYPE nandi_http_requests_total counter'), 'Contains requests counter header');
    assert.ok(text.includes('nandi_http_requests_total{method="GET",path="/api/v1/donors",status="200"} 2'), 'Counts 2 GET /api/v1/donors requests');
    assert.ok(text.includes('nandi_http_requests_total{method="GET",path="/api/v1/donors/:id",status="200"} 1'), 'Normalizes UUIDs to :id');
    assert.ok(text.includes('# TYPE nandi_http_request_duration_seconds histogram'), 'Contains latency histogram');
    assert.ok(text.includes('nandi_memory_heap_used_bytes'), 'Exposes system memory gauge');
    assert.ok(text.includes('nandi_uptime_seconds'), 'Exposes uptime');
  });

  await t.test('2. Kubernetes Health Probes: Liveness & Readiness', async () => {
    const checker = new HealthChecker(db);

    // Liveness Probe
    const liveness = checker.getLivenessReport();
    assert.strictEqual(liveness.status, 'ok', 'Liveness probe is ok');
    assert.ok(typeof liveness.uptime_seconds === 'number', 'Uptime is reported');

    // Readiness Probe
    const { isReady, report } = await checker.getReadinessReport(db);
    assert.strictEqual(isReady, true, 'Readiness probe reports true with healthy database');
    assert.strictEqual(report.components.database.status, 'up', 'Database component is up');
    assert.ok(report.components.database.latency_ms! >= 0, 'Database latency is measured');
    assert.strictEqual(report.components.database.details?.dialect, 'sqlite', 'Dialect is sqlite');
  });

  await t.test('3. Pluggable Cache & Automatic Repository Eviction', async () => {
    await cache.clear();

    const orderEntity = compileEntity({
      entity: 'Order',
      table_name: 'orders',
      docstatus_enabled: true,
      fields: [
        { key: 'customer', label: 'Customer', type: 'string', required: true },
        { key: 'amount', label: 'Amount', type: 'decimal', required: true }
      ]
    });
    db.syncTable(orderEntity);

    const repo = new Repository(orderEntity, db);
    await repo.save({ id: 'ord_1', customer: 'Alice', amount: 150 });
    const orderId = 'ord_1';

    // First findById: cache miss -> queries DB -> populates cache
    const firstRead = repo.findById(orderId);
    assert.strictEqual(firstRead?.customer, 'Alice');

    // Second findById: cache hit!
    const statsBefore = cache.stats();
    const secondRead = repo.findById(orderId);
    const statsAfter = cache.stats();

    assert.strictEqual(statsAfter.hits, statsBefore.hits + 1, 'Second findById increments cache hits');
    assert.strictEqual(secondRead?.customer, 'Alice');

    // Update record -> should auto-evict cache for this entity
    repo.update(orderId, { customer: 'Alice Updated' });

    // Cache should be evicted, fetching updated value directly
    const thirdRead = repo.findById(orderId);
    assert.strictEqual(thirdRead?.customer, 'Alice Updated', 'Cache was invalidated on update');
  });

  await t.test('4. Virtual & Computed Formula Fields in Metamodels', async () => {
    const invoiceEntity = compileEntity({
      entity: 'Invoice',
      table_name: 'invoices',
      fields: [
        { key: 'subtotal', label: 'Subtotal', type: 'decimal', required: true },
        { key: 'tax_rate', label: 'Tax Rate', type: 'decimal', required: true },
        {
          key: 'tax_amount',
          label: 'Tax Amount',
          type: 'decimal',
          compute: 'round(subtotal * tax_rate, 2)'
        },
        {
          key: 'net_total',
          label: 'Net Total (Virtual)',
          type: 'decimal',
          compute: 'round(subtotal + (subtotal * tax_rate), 2)',
          virtual: true // Should not exist as physical SQL column
        }
      ]
    });
    db.syncTable(invoiceEntity);

    const repo = new Repository(invoiceEntity, db);

    // Verify DDL did NOT create net_total physical column
    const tableInfo = await db.query<any>('PRAGMA table_info(invoices)');
    const columnNames = tableInfo.map((col: any) => col.name);
    assert.ok(columnNames.includes('subtotal'), 'Physical column subtotal exists');
    assert.ok(columnNames.includes('tax_amount'), 'Physical column tax_amount exists');
    assert.ok(!columnNames.includes('net_total'), 'Virtual column net_total is excluded from SQL schema');

    // Save invoice
    await repo.save({ id: 'inv_1', subtotal: 1000, tax_rate: 0.18 });
    const invId = 'inv_1';

    // Query invoice
    const invoice = repo.findById(invId);
    assert.strictEqual(invoice.tax_amount, 180, 'Computed stored tax_amount calculated correctly');
    assert.strictEqual(invoice.net_total, 1180, 'Computed virtual net_total calculated on read');
  });

  await t.test('5. Cryptographic Merkle-Chain Audit Vault & Tamper Detection', async () => {
    const audit = new AuditTracker(db);
    await audit.ensureTable();

    // Clear test audit table
    await db.execute('DELETE FROM audit_logs');

    // 1. Record series of audit events
    const entry1 = await audit.record({
      entity: 'Donor',
      recordId: 'donor_001',
      action: 'create',
      newRecord: { id: 'donor_001', name: 'Rajan Mehta', blood_group: 'O+' },
      userId: 'usr_admin',
      userEmail: 'admin@hospital.org'
    });

    const entry2 = await audit.record({
      entity: 'Donor',
      recordId: 'donor_001',
      action: 'update',
      oldRecord: { id: 'donor_001', name: 'Rajan Mehta', blood_group: 'O+' },
      newRecord: { id: 'donor_001', name: 'Rajan Mehta', blood_group: 'A+' },
      userId: 'usr_admin',
      userEmail: 'admin@hospital.org'
    });

    const entry3 = await audit.record({
      entity: 'Donor',
      recordId: 'donor_001',
      action: 'delete',
      oldRecord: { id: 'donor_001', name: 'Rajan Mehta', blood_group: 'A+' },
      userId: 'usr_admin',
      userEmail: 'admin@hospital.org'
    });

    // Verify hash linking
    assert.strictEqual(entry1.prev_hash, '0'.repeat(64), 'Genesis entry has 64 zero prev_hash');
    assert.strictEqual(entry2.prev_hash, entry1.hash, 'Entry 2 links cryptographically to Entry 1');
    assert.strictEqual(entry3.prev_hash, entry2.hash, 'Entry 3 links cryptographically to Entry 2');

    // 2. Initial verification should succeed 100%
    const initialVerify = await audit.verifyIntegrity();
    assert.strictEqual(initialVerify.verified, true, 'Audit trail integrity is valid');
    assert.strictEqual(initialVerify.total_checked, 3, 'Checked 3 entries');

    // 3. Simulate Direct Database SQL Tampering (e.g. Rogue DBA modifies action or changes)
    await db.execute(
      `UPDATE audit_logs SET changes = '{"blood_group":{"old":"O+","new":"B+"}}' WHERE id = ?`,
      [entry2.id]
    );

    // 4. Verification should now FAIL with exact diagnostic feedback!
    const tamperedVerify = await audit.verifyIntegrity();
    assert.strictEqual(tamperedVerify.verified, false, 'Tampering was successfully detected');
    assert.strictEqual(tamperedVerify.broken_at?.id, entry2.id, 'Identified exact corrupted entry ID');
    assert.ok(tamperedVerify.broken_at?.reason.includes('Data tampering detected'), 'Reason indicates hash mismatch');
  });

  // Cleanup
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});
