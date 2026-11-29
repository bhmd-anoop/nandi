import assert from 'node:assert/strict';
import { MemoryJobQueue } from '../core/jobs/memory-queue.js';
import { CronScheduler, matchesCron, parseCronExpression } from '../core/jobs/cron.js';
import { ensureOutboxTable, recordOutboxEvent, OutboxProcessor } from '../core/jobs/outbox.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { createServer } from '../core/server/http.js';

async function runJobsAndCronTests() {
  console.log('🐂 NANDI Framework — Running Phase 09 Async Jobs & Cron Tests...\n');

  // =========================================================================
  // 1. Cron Expression Parser & Matcher
  // =========================================================================
  console.log('▶ [1/6] Testing Cron Expression Parser & Matcher...');

  const every15Min = parseCronExpression('*/15 * * * *');
  assert.deepEqual(Array.from(every15Min.minutes), [0, 15, 30, 45]);
  assert.equal(every15Min.hours.size, 24);

  // Match test: Monday at 09:30
  // Note: month in JS Date constructor is 0-indexed (9 = October)
  const monday930 = new Date(2026, 9, 12, 9, 30, 0); // Oct 12, 2026 is Monday (dow = 1)
  assert.equal(monday930.getDay(), 1);

  assert.equal(matchesCron('30 9 * * 1', monday930), true, 'Should match exact Monday 09:30');
  assert.equal(matchesCron('*/15 9 * * 1-5', monday930), true, 'Should match weekday every 15 min');
  assert.equal(matchesCron('0 9 * * 1', monday930), false, 'Should not match 09:00 cron at 09:30');
  assert.equal(matchesCron('* * * * 0', monday930), false, 'Should not match Sunday cron on Monday');

  // Invalid cron handling
  assert.throws(() => parseCronExpression('invalid cron'), /expected 5 fields/i);
  assert.throws(() => parseCronExpression('60 * * * *'), /expected 0-59/i);

  console.log('  ✅ Cron parsing, ranges, steps, and date matching verified.');

  // =========================================================================
  // 2. In-Memory Job Queue: Execution & LifeCycle
  // =========================================================================
  console.log('\n▶ [2/6] Testing In-Memory Job Execution & Lifecycle...');

  const queue = new MemoryJobQueue({ maxGlobalConcurrency: 5 });

  let executedInvoiceId: string | null = null;
  queue.register({
    name: 'generate_invoice_pdf',
    timeoutMs: 5000,
    handle: async (ctx) => {
      ctx.logger.info(`Rendering PDF for invoice ${ctx.data.invoiceId}`);
      executedInvoiceId = ctx.data.invoiceId;
      return { pdfUrl: `https://storage.nandi.internal/invoices/${ctx.data.invoiceId}.pdf` };
    }
  });

  const job = await queue.dispatch('generate_invoice_pdf', { invoiceId: 'INV-2026-001' });
  assert.equal(job.status, 'queued');
  assert.ok(job.id);

  // Wait for worker to finish
  await queue.drain();

  const finishedJob = queue.getJob(job.id);
  assert.ok(finishedJob);
  assert.equal(finishedJob.status, 'completed');
  assert.equal(finishedJob.result.pdfUrl, 'https://storage.nandi.internal/invoices/INV-2026-001.pdf');
  assert.equal(executedInvoiceId, 'INV-2026-001');
  assert.ok(finishedJob.durationMs !== undefined && finishedJob.durationMs >= 0);
  assert.ok(finishedJob.logs.some(l => l.includes('Rendering PDF')));

  console.log('  ✅ Job successfully dispatched, executed asynchronously, and recorded.');

  // =========================================================================
  // 3. Concurrency Clamping & FIFO Ordering
  // =========================================================================
  console.log('\n▶ [3/6] Testing Concurrency Clamping & Execution Throttling...');

  let activeConcurrent = 0;
  let maxObservedConcurrent = 0;

  queue.register({
    name: 'heavy_data_sync',
    concurrency: 2, // Limit to at most 2 simultaneous executions
    handle: async (ctx) => {
      activeConcurrent++;
      maxObservedConcurrent = Math.max(maxObservedConcurrent, activeConcurrent);
      // Simulate async work
      await new Promise(r => setTimeout(r, 25));
      activeConcurrent--;
      return { synced: ctx.data.batch };
    }
  });

  await Promise.all([
    queue.dispatch('heavy_data_sync', { batch: 1 }),
    queue.dispatch('heavy_data_sync', { batch: 2 }),
    queue.dispatch('heavy_data_sync', { batch: 3 }),
    queue.dispatch('heavy_data_sync', { batch: 4 })
  ]);

  await queue.drain();

  assert.ok(maxObservedConcurrent <= 2, `Expected max concurrency <= 2, got ${maxObservedConcurrent}`);
  console.log(`  ✅ Concurrency clamped strictly (max observed concurrent: ${maxObservedConcurrent} <= 2).`);

  // =========================================================================
  // 4. Retries & Exponential Backoff
  // =========================================================================
  console.log('\n▶ [4/6] Testing Retries & Exponential Backoff...');

  let attemptsCounter = 0;
  queue.register({
    name: 'flaky_payment_webhook',
    retries: 2,
    backoffMs: 20, // fast backoff for test speed
    handle: async (ctx) => {
      attemptsCounter++;
      if (attemptsCounter < 3) {
        throw new Error(`Transient gateway timeout on attempt ${attemptsCounter}`);
      }
      return { paid: true };
    }
  });

  const retryJob = await queue.dispatch('flaky_payment_webhook', { tx: 'tx_999' });
  await queue.drain();

  const finalJob = queue.getJob(retryJob.id);
  assert.ok(finalJob);
  assert.equal(finalJob.status, 'completed');
  assert.equal(finalJob.attempt, 3);
  assert.equal(attemptsCounter, 3);
  assert.deepEqual(finalJob.result, { paid: true });

  console.log('  ✅ Retried failed job with exponential backoff until success on attempt 3.');

  // =========================================================================
  // 5. Cron Scheduler Integration & Outbox Processor
  // =========================================================================
  console.log('\n▶ [5/6] Testing Cron Scheduler & Transactional Outbox Pattern...');

  let cleanupTicks = 0;
  queue.register({
    name: 'nightly_cleanup',
    handle: async () => {
      cleanupTicks++;
    }
  });

  const scheduler = new CronScheduler(queue);
  scheduler.schedule('nightly_cleanup', '0 2 * * *'); // 02:00 AM daily

  // Synthetic date at 02:00 AM
  const date2AM = new Date(2026, 9, 12, 2, 0, 0);
  const triggered = scheduler.tick(date2AM);
  assert.deepEqual(triggered, ['nightly_cleanup']);

  await queue.drain();
  assert.equal(cleanupTicks, 1, 'Nightly cleanup job should have fired once');

  // Test Outbox Pattern with SQLite
  const db = new SQLiteAdapter(':memory:');
  await ensureOutboxTable(db);

  await recordOutboxEvent(db, 'generate_invoice_pdf', { invoiceId: 'INV-OUTBOX-99' }, 'corr-123');

  const outboxProcessor = new OutboxProcessor(db, queue);
  const processedCount = await outboxProcessor.processPending();
  assert.equal(processedCount, 1);

  await queue.drain();

  // Verify event is marked dispatched in DB
  const [outboxRow] = await db.query<any>('SELECT * FROM outbox_events WHERE correlation_id = ?', ['corr-123']);
  assert.equal(outboxRow.status, 'dispatched');
  assert.ok(outboxRow.processed_at);

  db.close();
  console.log('  ✅ Cron scheduler triggered accurately and Transactional Outbox processed cleanly.');

  // =========================================================================
  // 6. HTTP REST Endpoints for Jobs
  // =========================================================================
  console.log('\n▶ [6/6] Testing HTTP REST Endpoints (/api/v1/jobs)...');

  const server = createServer({ jobQueue: queue, port: 0, apiKeys: ['test-admin-key'] });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Dispatch job via HTTP POST
    const dispatchRes = await fetch(`${baseUrl}/api/v1/jobs/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nandi-API-Key': 'test-admin-key' },
      body: JSON.stringify({
        job: 'generate_invoice_pdf',
        data: { invoiceId: 'INV-HTTP-404' }
      })
    });

    assert.equal(dispatchRes.status, 202);
    const dispatchJson = await dispatchRes.json();
    assert.equal(dispatchJson.status, 'accepted');
    assert.ok(dispatchJson.jobId);

    await queue.drain();

    // 2. Query job status by ID
    const queryRes = await fetch(`${baseUrl}/api/v1/jobs/${dispatchJson.jobId}`, {
      headers: { 'X-Nandi-API-Key': 'test-admin-key' }
    });
    assert.equal(queryRes.status, 200);
    const queryJson = await queryRes.json();
    assert.equal(queryJson.job.status, 'completed');
    assert.equal(queryJson.job.data.invoiceId, 'INV-HTTP-404');

    // 3. List jobs
    const listRes = await fetch(`${baseUrl}/api/v1/jobs?status=completed`, {
      headers: { 'X-Nandi-API-Key': 'test-admin-key' }
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.ok(listJson.jobs.length >= 1);

    console.log('  ✅ HTTP API accepted job (202), tracked status, and listed jobs.');
  } finally {
    server.closeAllConnections?.();
    server.close();
  }

  console.log('\n🎉 ALL PHASE 09 ASYNC JOBS & CRON TESTS PASSED!\n');
  process.exit(0);
}

runJobsAndCronTests().catch((err) => {
  console.error('\n❌ Job & Cron test failed:', err);
  process.exit(1);
});
