# 🛡️ NANDI Framework — Enterprise Data Integrity & Resiliency Specification

> **Architectural Law:** A software framework must protect developers from the failure modes that emerge under real-world concurrency, distributed networks, and multi-entity operations. Eliminating CRUD boilerplate is meaningless if a framework allows lost updates, dual-write corruption, or fractional cent rounding errors.

---

## 1. Concurrency Control: Optimistic Locking (`_lock_version`)

### 1.1 The Failure Mode: The "Lost Update" Anomaly
In enterprise ERPs, multiple users or workers constantly read and edit shared business records:
1. **User A** opens Customer `cust_101` (Current `credit_limit: $10,000`).
2. **User B** opens Customer `cust_101` at the same time.
3. **User A** approves a credit upgrade to `$50,000` and clicks **Save**. The database updates `credit_limit = 50000`.
4. **User B** edits the customer's phone number and clicks **Save**. User B's payload still has `credit_limit: 10000`.
5. **The Catastrophe:** User B's update silently overwrites User A's approved credit limit back to `$10,000`. Neither user is alerted, causing unrecorded financial drift.

```
Time ──►
User A:  [Reads v1 (limit: 10k)] ───────────► [Saves v2 (limit: 50k)] ✅
User B:  [Reads v1 (limit: 10k)] ──────────────────────────────────────► [Saves v? (limit: 10k)] ❌ Overwrites A!
```

### 1.2 The Nandi Specification
Every entity with `settings.optimistic_locking: true` (default on) includes an automatic system column:
```sql
"_lock_version" INTEGER NOT NULL DEFAULT 1
```

#### Update Contract:
When updating a record, the client must supply the version it read. The SQL adapter executes:
```sql
UPDATE "tab_customers"
SET "phone" = ?, "credit_limit" = ?, "_lock_version" = "_lock_version" + 1, "updated_at" = ?
WHERE "id" = ? AND "_lock_version" = ?;
```

#### Concurrency Conflict Handling:
If `changes === 0`, it indicates that another user or process updated the record in the interim. Nandi rejects the mutation immediately and emits a `NandiConcurrencyConflictError`:

```typescript
throw new NandiDiagnosticError({
  category: 'CONCURRENCY_CONFLICT',
  entity: 'Customer',
  id: 'cust_101',
  why: 'This record was modified by another user or background task after you loaded it.',
  suggestion: 'Reload the record to review recent changes before re-submitting your edit.'
});
```

---

## 2. Multi-Entity Atomic Transactions (`Unit of Work`)

### 2.1 The Failure Mode: Partial State Writes
Enterprise transactions rarely touch a single entity. Booking a sales order requires:
1. Inserting the `SalesOrder` record.
2. Inserting 15 `SalesOrderItem` child rows.
3. Deducting inventory in `WarehouseStock`.
4. Updating `Customer.outstanding_balance`.

If step 3 fails (e.g., negative stock constraint violation), a naive system leaves steps 1 and 2 committed in the database, resulting in phantom orders and corrupted ledgers.

### 2.2 The Nandi Specification
Nandi provides a leak-proof Transaction Manager with nested savepoints and scoped repository binding:

```typescript
await app.db.transaction(async (tx) => {
  // All operations through tx share the exact same DB transaction / connection
  const orderRepo = tx.repository<SalesOrder>('SalesOrder');
  const stockRepo = tx.repository<WarehouseStock>('WarehouseStock');
  const custRepo  = tx.repository<Customer>('Customer');

  await orderRepo.save(newOrder);
  await stockRepo.decrementQuantities(newOrder.items);
  await custRepo.adjustBalance(newOrder.customer_id, newOrder.grand_total);

  // If any promise rejects or an error is thrown, tx automatically executes:
  // ROLLBACK (or ROLLBACK TO SAVEPOINT) and restores clean database state.
});
```

#### Invariants:
- **Automatic Rollback:** Any unhandled rejection or diagnostic error triggers an immediate `ROLLBACK`.
- **Nested Savepoints:** Calling `app.db.transaction()` inside an existing transaction generates a SQL `SAVEPOINT nandi_sp_<n>`, allowing granular nested rollbacks without failing outer operations.
- **Connection Isolation:** In pooled databases (PostgreSQL/MySQL), the transaction pins the connection to the async execution context (`AsyncLocalStorage`) preventing connection leaking.

---

## 3. Foreign Key Delete Cascades vs. Soft-Delete

### 3.1 The Failure Mode: Orphaned Active Child Records
When an entity is soft-deleted (`deleted_at` timestamp set), standard SQL foreign keys do nothing because the parent row is still physically present in the database table.
- A user soft-deletes Customer `cust_001`.
- The customer's 50 `Invoices` still have `deleted_at: null`.
- Running an active invoice query joins on Customer `WHERE customer.deleted_at IS NULL`, resulting in `NULL` customer pointers or phantom reporting gaps.

### 3.2 The Nandi Specification
Relations in the entity schema metamodel must explicitly declare their soft-delete behavior:

```json
{
  "key": "customer_id",
  "label": "Customer",
  "type": "relation",
  "target": "Customer",
  "on_delete": "cascade_soft"
}
```

#### Supported `on_delete` Modes:
| Mode | Behavior on Parent Soft-Delete | Behavior on Parent Hard Purge |
| :--- | :--- | :--- |
| **`cascade_soft`** | Atomically soft-deletes all child records referencing this parent (`deleted_at = now()`, `deleted_by = user`). Restoring parent restores children. | Executes physical `CASCADE DELETE`. |
| **`restrict`** *(Default)* | Aborts soft-deletion if any active (`deleted_at IS NULL`) child records exist. | Aborts hard-deletion if foreign key references exist. |
| **`set_null`** | Sets child foreign key column to `NULL`. Requires field to be non-required. | Sets child foreign key column to `NULL`. |

---

## 4. Fixed-Point Financial Decimal & Currency Precision

### 4.1 The Failure Mode: IEEE 754 Floating-Point Drift
JavaScript numbers are standard double-precision 64-bit binary floating point numbers:
```javascript
0.1 + 0.2 === 0.30000000000000004 // true!
19.99 * 100 === 1998.9999999999998 // true!
```
In accounting, payroll, and tax compliance (GST, VAT, Sales Tax), fractional rounding errors compound across thousands of transactions, resulting in failed financial audits.

### 4.2 The Nandi Specification
- **Storage Contract:**
  - `currency` and `decimal` field types are **never** stored or manipulated as raw JavaScript floats.
  - In SQLite: stored as exact text strings (`TEXT`) or scaled integer minor units (`INTEGER` cents/paise).
  - In PostgreSQL: compiled to `NUMERIC(precision, scale)`.
- **Runtime Arithmetic Engine:**
  - Calculations across currency fields use an embedded arbitrary-precision fixed-point math engine (e.g. `Decimal.js` / `BigInt` scaling).
  - Schema configuration specifies exact scale:
    ```json
    {
      "key": "unit_price",
      "type": "currency",
      "precision": 18,
      "scale": 4,
      "rounding": "half_even" // Banker's rounding
    }
    ```

---

## 5. Idempotency Key Engine & Network Retry Deduplication

### 5.1 The Failure Mode: Duplicate Execution on Retries
In distributed environments, mobile clients and webhook callers frequently experience timeouts:
1. Client sends `POST /api/v1/billing/invoices` with credit card payment instructions.
2. Nandi processes the payment and writes the invoice to the database.
3. The client's mobile network drops before receiving the HTTP `200 OK` response.
4. The client's network stack automatically retries the request.
5. **The Catastrophe:** Without idempotency, the customer is double-billed and duplicate invoices are created.

### 5.2 The Nandi Specification
All mutating HTTP endpoints (`POST`, `PUT`, `DELETE`) accept an `Idempotency-Key` header:
```http
POST /api/v1/crm/customers HTTP/1.1
Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
```

```
Incoming Request (Idempotency-Key: <key>)
                   │
                   ▼
       ┌────────────────────────┐
       │ Check _nandi_idempotency│
       └───────────┬────────────┘
                   │
         ┌─────────┴─────────┐
         │ Record Found?     │
         └─────────┬─────────┘
        YES        │        NO
        ┌──────────┴──────────┐
        ▼                     ▼
┌───────────────┐     ┌───────────────────────────────────┐
│ Check Status  │     │ 1. Insert key (status: 'processing')│
└───────┬───────┘     │ 2. Execute business transaction    │
        │             │ 3. Cache response & status: 'done' │
 ┌──────┴──────┐      └───────────────────────────────────┘
 ▼             ▼
[done]     [processing]
Return     Return 409 Conflict
cached     ("Concurrent request in-flight")
response
```

#### Idempotency Table Schema:
```sql
CREATE TABLE "_nandi_idempotency_keys" (
  "key" TEXT PRIMARY KEY,
  "endpoint" TEXT NOT NULL,
  "status" TEXT NOT NULL,       -- 'processing' | 'completed'
  "response_code" INTEGER,
  "response_body" TEXT,
  "created_at" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL    -- Default 24 hour TTL
);
```

---

## 6. The Transactional Outbox Pattern

### 6.1 The Failure Mode: The Dual-Write Problem
When an invoice is approved, the system must update the database AND dispatch a webhook / trigger an email:
- **Approach A (Email first):** Send email $\rightarrow$ DB crashes $\rightarrow$ Customer receives email for an invoice that was never created.
- **Approach B (DB first):** Write to DB $\rightarrow$ Node process killed by OOM or restart $\rightarrow$ Database updated, but email/webhook never fires.

### 6.2 The Nandi Specification
Nandi adopts the **Transactional Outbox Pattern**:
1. When an entity event occurs, an event record is written into `_nandi_outbox` **inside the exact same database transaction** as the entity mutation.
2. Because both writes occur in the same atomic transaction, either both succeed or both roll back.

```sql
BEGIN TRANSACTION;
  INSERT INTO "tab_invoices" (...) VALUES (...);
  INSERT INTO "_nandi_outbox" ("id", "event", "aggregate_type", "aggregate_id", "payload", "status") 
  VALUES ('evt_101', 'invoice.created', 'Invoice', 'inv_5001', '{"amount": 1500}', 'pending');
COMMIT;
```

3. A lightweight background worker polls `_nandi_outbox` for `pending` events, dispatches them to webhooks/queues, and marks them `delivered`.
4. **Guaranteed Delivery:** Provides guaranteed **at-least-once** event delivery, resilient against process crashes and network failures.

---

## 7. Distributed Migration Lock in Clustered Deployments

### 7.1 The Failure Mode: Multi-Pod Migration Collisions
In modern containerized deployments (Kubernetes, AWS ECS, Google Cloud Run), rolling updates deploy multiple instances concurrently:
1. Version `2.1.0` is deployed with 4 replica pods.
2. All 4 pods boot at the exact same millisecond.
3. All 4 pods detect pending database migrations and execute `ALTER TABLE tab_customers ADD COLUMN...` simultaneously.
4. **The Catastrophe:** Database table locks conflict, causing DDL deadlocks, corrupted migration states, and failed deployments.

### 7.2 The Nandi Specification
Nandi enforces a distributed lock mechanism before any migration is evaluated or applied:

```sql
CREATE TABLE IF NOT EXISTS "_nandi_migration_lock" (
  "id" INTEGER PRIMARY KEY CHECK (id = 1),
  "is_locked" INTEGER NOT NULL DEFAULT 0,
  "locked_by" TEXT,
  "locked_at" TEXT,
  "expires_at" TEXT
);
```

#### Lock Acquisition Algorithm:
1. Instance executes an atomic acquisition query:
   ```sql
   UPDATE "_nandi_migration_lock"
   SET "is_locked" = 1, "locked_by" = 'pod-app-85bc94', "locked_at" = datetime('now'), "expires_at" = datetime('now', '+5 minutes')
   WHERE "id" = 1 AND ("is_locked" = 0 OR "expires_at" < datetime('now'));
   ```
2. If update succeeds (`changes === 1`), this instance is the **Migration Leader** and applies the pending migration batch.
3. Other instances enter a non-blocking wait loop, polling until `is_locked === 0` and the schema version matches the code expectation.
4. **Deadlock Protection:** If the migration leader crashes mid-migration, the lease expires after 5 minutes (`expires_at`), preventing permanently stuck deployment pipelines.

---

## 8. Summary of Architectural Guarantees

| Concern | Primary Defense | Invariant |
| :--- | :--- | :--- |
| **Lost Updates** | Optimistic Locking (`_lock_version`) | Rejects silent overwrite; throws `NandiConcurrencyConflictError` |
| **Partial Multi-Entity Writes** | `app.db.transaction()` | All-or-nothing atomic commits with automatic savepoints |
| **Orphaned Relations on Delete** | Metamodel `on_delete: cascade_soft` | Child rows automatically soft-deleted inside parent transaction |
| **Accounting Drift** | Fixed-Point Scale & Precision | Zero IEEE 754 floating point arithmetic on currency fields |
| **Double Billing on Retries** | `Idempotency-Key` Header & Cache | Returns cached response without re-executing mutations |
| **Dual-Write Event Loss** | Transactional Outbox Pattern | Outbox events committed inside the same DB transaction |
| **Clustered Deployments** | Distributed Migration Lock Lease | Exactly one pod runs DDL; others wait for completion |
