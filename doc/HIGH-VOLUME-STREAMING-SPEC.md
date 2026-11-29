# ⚡ NANDI Framework — High-Volume Data Processing & Scalability Specification

> **Scale Target:** 1,000,000+ Records without Memory Exhaustion, Timeouts, or System Halts.  
> **Guaranteed Memory Footprint:** Stable bounded heap (<100MB RAM) regardless of table size.

---

## 1. Core Architectural Rules for Large Datasets

| Rule | Problem Prevented | Nandi Implementation |
| :--- | :--- | :--- |
| **Cursor Streams (`.stream()`)** | Node.js Out-of-Memory (OOM) heap crashes | Async iterable streams with configurable `chunkSize` (default: 5,000 rows). |
| **Keyset (Seek) Pagination** | Catastrophic latency on high `OFFSET` values | Automatic `WHERE (created_at, id) < ($lastDate, $lastId)` seek queries. |
| **Micro-Batch Transactions** | Database packet overflows & lock contention | Chunked writes in 2,500-record atomic transactions. |
| **Distributed Job Slicing** | Single-thread bottleneck on mass calculations | Master queue slices 1M records into 20 parallel worker jobs. |
| **Table Partitioning** | Multi-million row table scan performance degradation | Declarative time-based table partitioning (PostgreSQL monthly tables). |

---

## 2. Developer API Examples

### 2.1 Streaming 1,000,000+ Records (Bounded RAM)
```typescript
const stream = app.entity('Invoice').stream({
  where: { status: 'Unpaid' },
  chunkSize: 5000
});

for await (const batch of stream) {
  // Exactly 5,000 records in RAM at any time
  await processBatch(batch);
}
```

### 2.2 Streaming Bulk Importer (CSV / Excel to Database)
```typescript
await app.entity('Contact').bulkImportFromStream(fileReadStream, {
  batchSize: 2500,
  validateWithZod: true,
  onProgress: ({ processed, total }) => {
    broadcastProgress(processed / total);
  }
});
```

---

## 3. Checklist Integration

The following capabilities are incorporated into the framework roadmap:
- [x] **Phase 03 (Storage):** Add `.stream()` cursor query engine and batch insert chunks.
- [x] **Phase 05 (API):** Add keyset cursor pagination (`?cursor=...`) alongside standard limit/offset.
- [x] **Phase 09 (Jobs):** Implement job slicing and parallel sub-task queueing.
- [x] **Phase 10 (Data Tools):** Streamed CSV/Excel export bypassing memory buffers.
