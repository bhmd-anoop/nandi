import assert from 'node:assert';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { TransactionalOutboxRelay, OutboxEventRecord } from '../core/notifications/outbox.js';

console.log('📬 NANDI Framework — Running Transactional Outbox Relay & Kill-Recovery Tests...\n');

async function runOutboxTests() {
  const adapter = new SQLiteAdapter(':memory:');
  await TransactionalOutboxRelay.ensureTable(adapter);

  // Set up mock business table
  await adapter.execute(`
    CREATE TABLE IF NOT EXISTS test_orders (
      id TEXT PRIMARY KEY,
      customer TEXT NOT NULL,
      amount REAL NOT NULL
    );
  `);

  // =========================================================================
  // Test 1: Atomic Rollback (Zero Phantom Events)
  // =========================================================================
  console.log('▶ [1/4] Testing Atomic Rollback: failed business tx produces ZERO outbox events...');

  let rolledBackEventId: string | null = null;
  try {
    await adapter.transaction(async (tx) => {
      await tx.execute(`INSERT INTO test_orders (id, customer, amount) VALUES ('ord_fail', 'Bad Corp', 999)`);
      rolledBackEventId = await TransactionalOutboxRelay.stageEvent(tx, 'order.created', { orderId: 'ord_fail' });
      // Inject unexpected failure inside transaction
      throw new Error('SIMULATED_DB_ERROR_FORCE_ROLLBACK');
    });
  } catch {
    // Expected rollback
  }

  // Assert neither order nor outbox event exists
  const orderCheck = await adapter.query(`SELECT * FROM test_orders WHERE id = 'ord_fail'`);
  assert.strictEqual(orderCheck.length, 0, 'Order row must be rolled back');

  if (rolledBackEventId) {
    const outboxCheck = await TransactionalOutboxRelay.getById(adapter, rolledBackEventId);
    assert.strictEqual(outboxCheck, null, 'Outbox event must NOT exist if transaction rolled back');
  }
  console.log('  ✅ Atomic rollback verified: zero phantom outbox events on aborted transaction.');

  // =========================================================================
  // Test 2: The Kill Test (Crash Between Commit & Send, Zero Event Loss)
  // =========================================================================
  console.log('\n▶ [2/4] Testing Kill-Between-Commit-and-Send Crash Recovery...');

  let stagedEventId: string;

  // Process 1: Commits business record + stages outbox event, then IMMEDIATELY crashes
  await adapter.transaction(async (tx) => {
    await tx.execute(`INSERT INTO test_orders (id, customer, amount) VALUES ('ord_2026_01', 'Apollo Hospital', 1450)`);
    stagedEventId = await TransactionalOutboxRelay.stageEvent(tx, 'order.created', {
      orderId: 'ord_2026_01',
      customer: 'Apollo Hospital',
      amount: 1450
    });
  });

  // Verify state after commit: order is committed, outbox event is pending
  const committedOrder = await adapter.query(`SELECT * FROM test_orders WHERE id = 'ord_2026_01'`);
  assert.strictEqual(committedOrder.length, 1);

  const pendingEvent = await TransactionalOutboxRelay.getById(adapter, stagedEventId!);
  assert.ok(pendingEvent);
  assert.strictEqual(pendingEvent.status, 'pending');

  // --- SIMULATED HARD CRASH: Process dies here before any HTTP / network call is executed ---
  // (In-memory state wiped, network call never happened)

  // --- RECOVERY: New worker instance boots up and runs relay ---
  const deliveredMessages: any[] = [];
  const mockTransport = async (evt: OutboxEventRecord) => {
    deliveredMessages.push({
      eventType: evt.event_type,
      payload: JSON.parse(evt.payload)
    });
  };

  const relayResult = await TransactionalOutboxRelay.pollAndRelay(adapter, mockTransport);
  assert.strictEqual(relayResult.processed, 1, 'Recovered worker must deliver pending event');
  assert.strictEqual(deliveredMessages.length, 1);
  assert.strictEqual(deliveredMessages[0].eventType, 'order.created');
  assert.strictEqual(deliveredMessages[0].payload.orderId, 'ord_2026_01');

  // Verify event is now marked 'processed'
  const processedEvent = await TransactionalOutboxRelay.getById(adapter, stagedEventId!);
  assert.strictEqual(processedEvent?.status, 'processed');
  assert.ok(processedEvent?.processed_at);

  console.log('  ✅ Kill test proven: crashed process between commit and send recovered with ZERO event loss.');

  // =========================================================================
  // Test 3: Transient Failure & Exponential Backoff Retry
  // =========================================================================
  console.log('\n▶ [3/4] Testing Transient Network Failure & Exponential Backoff...');

  const flakyEventId = await TransactionalOutboxRelay.stageEvent(adapter, 'notification.sms', {
    to: '+919876543210',
    text: 'Blood unit ready'
  }, { maxRetries: 3 });

  let attemptCount = 0;
  const failingTransport = async () => {
    attemptCount++;
    throw new Error('ETIMEDOUT: Connection to SMS gateway timed out');
  };

  // Attempt 1: Fails
  const resAttempt1 = await TransactionalOutboxRelay.pollAndRelay(adapter, failingTransport);
  assert.strictEqual(resAttempt1.failed, 1);
  assert.strictEqual(attemptCount, 1);

  const failedRec1 = await TransactionalOutboxRelay.getById(adapter, flakyEventId);
  assert.strictEqual(failedRec1?.status, 'failed');
  assert.strictEqual(failedRec1?.retry_count, 1);
  assert.ok(failedRec1?.next_retry_at);

  // Polling immediately should NOT pick it up because next_retry_at is in future (backoff)
  const resImmediate = await TransactionalOutboxRelay.pollAndRelay(adapter, failingTransport);
  assert.strictEqual(resImmediate.processed, 0);
  assert.strictEqual(resImmediate.failed, 0, 'Must respect exponential backoff timestamp');

  console.log('  ✅ Transient failure handled with retry counter and exponential backoff delay.');

  // =========================================================================
  // Test 4: Dead Letter Queue (DLQ) Routing for Poison Pills
  // =========================================================================
  console.log('\n▶ [4/4] Testing Dead Letter Queue (DLQ) Routing on Max Retries...');

  const poisonEventId = await TransactionalOutboxRelay.stageEvent(adapter, 'poison.pill', {
    corrupt: true
  }, { maxRetries: 2 });

  const alwaysFailTransport = async () => {
    throw new Error('FATAL_UNPROCESSABLE_PAYLOAD');
  };

  // Force time forward for retries
  await adapter.execute(`UPDATE outbox_events SET next_retry_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`, [poisonEventId]);
  await TransactionalOutboxRelay.pollAndRelay(adapter, alwaysFailTransport);

  await adapter.execute(`UPDATE outbox_events SET next_retry_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`, [poisonEventId]);
  const dlqResult = await TransactionalOutboxRelay.pollAndRelay(adapter, alwaysFailTransport);

  assert.strictEqual(dlqResult.deadLetter, 1, 'Event reaching max retries must route to DLQ');

  const deadLetterRec = await TransactionalOutboxRelay.getById(adapter, poisonEventId);
  assert.strictEqual(deadLetterRec?.status, 'dead_letter');
  assert.strictEqual(deadLetterRec?.retry_count, 2);
  assert.ok(deadLetterRec?.last_error?.includes('FATAL_UNPROCESSABLE_PAYLOAD'));

  console.log('  ✅ Dead Letter Queue verified: poison pills isolated without stalling outbox processing.');

  console.log('\n🎉 ALL TRANSACTIONAL OUTBOX & KILL-RECOVERY TESTS PASSED!\n');
}

runOutboxTests().catch((err) => {
  console.error('\n❌ Outbox Tests Failed:', err);
  process.exit(1);
});
