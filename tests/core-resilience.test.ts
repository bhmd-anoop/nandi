import assert from 'node:assert';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { MigrationLockEngine } from '../core/storage/migration-lock.js';
import { DocumentSequenceEngine } from '../core/schema/sequence.js';
import { IdempotencyEngine } from '../core/server/idempotency.js';

console.log('🛡️ NANDI Framework — Running Core Resilience & Invariant Concurrency Tests...\n');

async function runResilienceTests() {
  const adapter = new SQLiteAdapter(':memory:');

  // =========================================================================
  // 1. Distributed Migration Lock Verification
  // =========================================================================
  console.log('▶ [1/3] Testing Distributed Migration Lock (Contention, Timeout & Release)...');

  // Acquire lock
  const lock = await MigrationLockEngine.acquire(adapter, 2000);
  assert.strictEqual(lock.acquired, true, 'First instance must acquire lock');
  assert.ok(lock.workerId);

  // Second instance contending for lock must timeout and throw E_MIGRATION_LOCK_TIMEOUT
  await assert.rejects(
    async () => {
      await MigrationLockEngine.acquire(adapter, 150);
    },
    (err: any) => {
      assert.strictEqual(err.code, 'E_MIGRATION_LOCK_TIMEOUT');
      return true;
    }
  );

  // Verify non-owner cannot release another node's lock
  await MigrationLockEngine.release(adapter, 'different_rogue_worker');
  const statusStillHeld = await MigrationLockEngine.status(adapter);
  assert.strictEqual(statusStillHeld.isLocked, true, 'Rogue worker must NOT be able to release another worker lock');

  // Owner releases lock
  await MigrationLockEngine.release(adapter, lock.workerId);
  const statusReleased = await MigrationLockEngine.status(adapter);
  assert.strictEqual(statusReleased.isLocked, false);

  // Now acquire again via withLock helper
  let workDone = false;
  await MigrationLockEngine.withLock(adapter, async () => {
    workDone = true;
  });
  assert.strictEqual(workDone, true, 'withLock must execute work and auto-release');
  console.log('  ✅ Distributed migration lock verified: mutual exclusion, timeout guard, and auto-cleanup.');

  // =========================================================================
  // 2. Gap-Safe Document Sequence Engine Verification
  // =========================================================================
  console.log('\n▶ [2/3] Testing Gap-Safe Document Sequences & Concurrency...');

  const template = 'DON-.YYYY.-.#####';
  const testDate = new Date('2026-03-15T00:00:00Z');

  // Sequential generation
  const id1 = await DocumentSequenceEngine.next(adapter, template, { date: testDate });
  const id2 = await DocumentSequenceEngine.next(adapter, template, { date: testDate });
  const id3 = await DocumentSequenceEngine.next(adapter, template, { date: testDate });

  assert.strictEqual(id1, 'DON-2026-00001');
  assert.strictEqual(id2, 'DON-2026-00002');
  assert.strictEqual(id3, 'DON-2026-00003');

  // Concurrent generation under Promise.all: must produce zero duplicate numbers and zero gaps
  const concurrentPromises = Array.from({ length: 25 }, () =>
    DocumentSequenceEngine.next(adapter, 'INV-.YYYY.-.#####', { date: testDate })
  );
  const generatedIds = await Promise.all(concurrentPromises);

  assert.strictEqual(generatedIds.length, 25);
  const uniqueIds = new Set(generatedIds);
  assert.strictEqual(uniqueIds.size, 25, 'Every generated sequence ID must be unique');

  // Verify numerical continuity (00001 to 00025)
  const numbers = generatedIds.map((id) => parseInt(id.replace('INV-2026-', ''), 10)).sort((a, b) => a - b);
  for (let i = 0; i < 25; i++) {
    assert.strictEqual(numbers[i], i + 1, `Gap detected at index ${i}`);
  }
  console.log('  ✅ Gap-safe sequences verified: zero collisions, zero numbering gaps across 25 concurrent requests.');

  // =========================================================================
  // 3. RFC-Compliant Idempotency Key Engine Verification
  // =========================================================================
  console.log('\n▶ [3/3] Testing Idempotency Keys (Replay, Hash Match & Conflict Guard)...');

  const key = 'idem_req_abc_123';
  const reqHash1 = IdempotencyEngine.computeRequestHash('POST', '/api/v1/blood-issues', {
    donor_id: 'dnr_1',
    amount: 1450
  });

  let executionCount = 0;
  const mockWork = async () => {
    executionCount++;
    return { statusCode: 201, body: { id: 'iss_created', status: 'SUCCESS' } };
  };

  // First execution: creates record
  const res1 = await IdempotencyEngine.executeIdempotent(adapter, key, reqHash1, mockWork);
  assert.strictEqual(res1.replayed, false);
  assert.strictEqual(res1.statusCode, 201);
  assert.strictEqual(executionCount, 1);

  // Second execution with SAME payload: must replay without calling mockWork again
  const res2 = await IdempotencyEngine.executeIdempotent(adapter, key, reqHash1, mockWork);
  assert.strictEqual(res2.replayed, true);
  assert.strictEqual(res2.statusCode, 201);
  assert.strictEqual(executionCount, 1, 'Operation must NOT execute twice');
  assert.deepStrictEqual(JSON.parse(res2.responseBody), { id: 'iss_created', status: 'SUCCESS' });

  // Third execution with DIFFERENT payload: must throw E_IDEMPOTENCY_CONFLICT
  const reqHashDiffering = IdempotencyEngine.computeRequestHash('POST', '/api/v1/blood-issues', {
    donor_id: 'dnr_2', // Differing donor!
    amount: 1450
  });

  await assert.rejects(
    async () => {
      await IdempotencyEngine.executeIdempotent(adapter, key, reqHashDiffering, mockWork);
    },
    (err: any) => {
      assert.strictEqual(err.code, 'E_IDEMPOTENCY_CONFLICT');
      return true;
    }
  );
  assert.strictEqual(executionCount, 1, 'Conflict payload must not trigger execution');
  console.log('  ✅ Idempotency verified: identical requests replayed, payload mismatches rejected with E_IDEMPOTENCY_CONFLICT.');

  console.log('\n🎉 ALL CORE RESILIENCE & CONCURRENCY TESTS PASSED!\n');
}

runResilienceTests().catch((err) => {
  console.error('\n❌ Resilience Tests Failed:', err);
  process.exit(1);
});
