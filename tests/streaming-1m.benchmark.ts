import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { compileEntity } from '../core/schema/compiler.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';

console.log('⚡ NANDI Framework — 1,000,000 Records Streaming Benchmark\n');

const customerJson = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'modules/crm/entities/customer.json'), 'utf-8')
);
const compiledCustomer = compileEntity(customerJson);

// Use a temporary disk file so 1M records don't occupy in-memory DB heap
const dbPath = path.resolve(process.cwd(), 'benchmark_1m.db');
if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

const adapter = new SQLiteAdapter(dbPath);
adapter.syncTable(compiledCustomer);
const repo = new Repository(compiledCustomer, adapter);

const TOTAL_RECORDS = 1_000_000;
const BATCH_SIZE = 5_000;

console.log(`[Phase 1] Ingesting ${TOTAL_RECORDS.toLocaleString()} records via chunked bulk save...`);
const startIngest = Date.now();

// Async generator yielding records one by one without holding 1M objects in memory
async function* recordGenerator() {
  for (let i = 1; i <= TOTAL_RECORDS; i++) {
    yield {
      id: `cust_${String(i).padStart(8, '0')}`,
      name: `Enterprise Customer ${i}`,
      email: `customer_${i}@company.com`,
      credit_limit: (i % 100) * 1000,
      status: i % 3 === 0 ? 'Active' : 'Inactive'
    };
  }
}

// Bulk save using the AsyncIterable stream generator directly
await repo.save(recordGenerator(), {
  batchSize: BATCH_SIZE,
  mode: 'atomic',
  onConflict: 'ignore'
});

const ingestDuration = ((Date.now() - startIngest) / 1000).toFixed(2);
const ingestThroughput = Math.round(TOTAL_RECORDS / Number(ingestDuration));
console.log(`  ✅ Ingested ${TOTAL_RECORDS.toLocaleString()} records in ${ingestDuration}s (${ingestThroughput.toLocaleString()} records/sec)`);

// -------------------------------------------------------------
// Benchmark Phase 2: Stream 1,000,000 Records with Memory Watcher
// -------------------------------------------------------------
console.log(`\n[Phase 2] Streaming ${TOTAL_RECORDS.toLocaleString()} records with memory ceiling check...`);

let processed = 0;
let peakHeapBytes = 0;
const initialHeapBytes = process.memoryUsage().heapUsed;
const startStream = Date.now();

for await (const batch of repo.stream({ chunkSize: 2_500 })) {
  processed += batch.length;

  const currentHeap = process.memoryUsage().heapUsed;
  if (currentHeap > peakHeapBytes) {
    peakHeapBytes = currentHeap;
  }

  if (processed % 200_000 === 0) {
    const currentMB = (currentHeap / 1024 / 1024).toFixed(1);
    console.log(`  ... streamed ${processed.toLocaleString()} records (current heap: ${currentMB} MB)`);
  }
}

const streamDuration = ((Date.now() - startStream) / 1000).toFixed(2);
const streamThroughput = Math.round(TOTAL_RECORDS / Number(streamDuration));
const peakHeapMB = (peakHeapBytes / 1024 / 1024).toFixed(2);
const initialHeapMB = (initialHeapBytes / 1024 / 1024).toFixed(2);

console.log('\n📊 BENCHMARK RESULTS:');
console.log('───────────────────────────────────────────────────────');
console.log(`Total Records Streamed:   ${processed.toLocaleString()}`);
console.log(`Streaming Time:           ${streamDuration}s`);
console.log(`Streaming Throughput:     ${streamThroughput.toLocaleString()} records/sec`);
console.log(`Initial Heap Memory:      ${initialHeapMB} MB`);
console.log(`Peak Heap Memory:         ${peakHeapMB} MB`);
console.log('───────────────────────────────────────────────────────');

// Clean up benchmark DB
if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

// Hard assertion: Heap memory must NOT exceed 120 MB ceiling for 1M records!
assert.strictEqual(processed, TOTAL_RECORDS, 'Did not process all 1M records');
assert.ok(
  peakHeapBytes < 120 * 1024 * 1024,
  `[Memory Failure] Peak heap memory exceeded 120 MB ceiling: ${peakHeapMB} MB`
);

console.log(`🏆 SUCCESS: 1,000,000 records processed smoothly! Peak memory: ${peakHeapMB} MB (well below ceiling)\n`);
