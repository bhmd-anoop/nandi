# 🏛️ NANDI Framework — Core Engineering Principles & Risk Mitigations

> **Status:** Active Engineering Governance  
> Every principle listed here is enforced by tests and architectural invariants.

---

## 1. Dynamic SQL Safety & Identifier Protection
- **Identifier Whitelisting:** Table and field names in query parameters (`?sort=`, `?filter[]`) must strictly exist in the compiled entity schema.
- **Quote Everything:** All SQL identifiers must be escaped with dialect-specific quotes (`"table"."col"` or `` `table`.`col` ``). Never interpolate unquoted strings into SQL clauses.
- **Operator & Type Validation:** Operators are restricted to a closed set (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `like`). Filter values are validated against the schema's field type (e.g., rejecting string inputs on numeric fields).
- **Complexity Clamps:** Maximum 10 filters per query, maximum 2 levels of nested conditions, maximum 100 records per page.
- **Permission Leak Prevention:** Row-Level Security (RLS) and field-level visibility apply to filters and sorts. Users cannot probe or infer hidden fields (e.g. `salary`) by sorting or filtering on them.

---

## 2. Schema Evolution & Reviewable Migrations
- **No Silent Drops:** Diffing schema against the live DB must treat an unexplained missing column as a **fatal error**, never an automatic drop. Drops must be explicit.
- **Explicit Renames:** Column renames require `"renamed_from": "old_name"` in the entity JSON to emit `RENAME COLUMN` rather than `DROP` + `ADD`.
- **Multi-Dialect Compatibility:** SQLite requires table rebuilds for many operations, whereas Postgres/MySQL support in-place alters. All generated migrations must be tested against SQLite and Postgres in CI.
- **Large-Table Migration Patterns:** Zero-downtime migrations on tables with >1M rows:
  - Adding indexes must use `CREATE INDEX CONCURRENTLY` (Postgres).
  - Adding columns with defaults must follow the multi-step pattern: add nullable column → backfill in micro-batches → add `NOT NULL` constraint.
- **Migration Tracking Table:** Store applied migrations in `_nandi_migrations` with SHA-256 checksums.
- **Down Migrations:** `down()` is optional (production environments are roll-forward).
- **Module Dependency Ordering:** Migrations execute in topological order based on `depends_on`.

---

## 3. Metadata Performance (Compile at Boot)
- **Zero Runtime JSON Traversal:** Entity JSON schemas are parsed and compiled **once at boot**, then frozen with `Object.freeze()`.
- **No Per-Request Schema Construction:** Validators, identifier sets, and query AST templates are instantiated at boot.
- **Benchmark-Driven:** If validation becomes a bottleneck under profiling, migrate from Zod to Ajv or TypeBox (which compile directly into code-generated JavaScript functions).

---

## 4. First-Class Escape Hatches with Guardrails
- **Auditable Raw SQL:** `app.db.raw()` bypasses RLS, tenancy, and audit logging. It is exposed explicitly as `app.db.unsafe.raw()` and emits an audit warning when invoked.
- **Secure Custom Endpoints:** Custom routes mounted in `endpoints.ts` inherit authentication and permission middleware by default, with explicit opt-out (`{ public: true }`).
- **Custom UI Components:** Individual form fields can be overridden by pointing to custom UI components (`"component": "./components/SpecialWidget.tsx"`).

---

## 5. Module Governance & Conflict Resolution
- **Namespace Extension Fields:** Modules extending another module's entity must prefix new fields with their module name (e.g. `billing_tax_id`).
- **Collision Detection:** The boot compiler builds a global field registry and halts startup if two modules attempt to declare the same column name.
- **Dependency Versioning:** Modules declare SemVer ranges in `manifest.json`. Circular dependencies and diamond version conflicts are caught at boot via topological sort.
- **Uninstall Semantics:** When a module is removed, its extension columns remain untouched by default (data retention). Drops require an explicit migration command.

---

## 6. Bulk & Streaming as the Default Repository API
- **Bulk-First Contract:** The repository API natively accepts `T | T[] | AsyncIterable<T>`. Single-row `save(T)` is merely `save([T])` internally.
- **Upsert Semantics:** `save()` accepts `{ onConflict?: 'update' | 'ignore', conflictKeys?: string[] }`.
- **Failure Modes:**
  - `mode: 'atomic'` (default): One invalid row rolls back the entire transaction.
  - `mode: 'collect-errors'`: Returns `{ inserted: number, errors: [{ index, error }] }`.
- **Safe Batch Chunking:** Operations are chunked internally to respect database parameter limits (Postgres: ~65,535 parameters; SQLite: ~32,766). Chunk size = `Math.floor(MAX_PARAMS / fieldCount)`.
- **Batch Hooks:** Lifecycle hooks expose `beforeSaveMany(records, ctx)` so validation and relation verification can be performed in bulk (e.g. `WHERE id IN (...)`), eliminating the N+1 query problem.
- **Streaming Reads:** `.stream()` returns an `AsyncIterable` yielding bounded batches, keeping heap usage constant (<100MB) regardless of row count.

---

## 7. Optimistic Locking & Concurrency Protection
- **`_lock_version` Invariant:** Every mutating entity includes an automatic `_lock_version INTEGER DEFAULT 1`.
- **Atomic Compare-and-Swap:** Updates execute `WHERE id = ? AND _lock_version = ?`. If `changes === 0`, throw `NandiConcurrencyConflictError`.
- **Zero Lost Updates:** Never allow a slower request to overwrite newer data without explicit user review.

---

## 8. Multi-Entity Atomic Transactions (Unit of Work)
- **`app.db.transaction(async (tx) => { ... })`:** Multi-entity operations (e.g. Sales Order + Order Items + Stock Deduction + Ledger Balance) must execute inside a single atomic database transaction.
- **Nested Savepoints:** Sub-transactions compile to SQL `SAVEPOINT`, allowing isolated rollback of optional steps without rolling back the parent transaction.
- **Async Context Binding:** In connection-pooled databases, the active transaction connection is bound to `AsyncLocalStorage` to eliminate connection leaking.

---

## 9. Soft-Delete Cascades & Relational Integrity
- **No Orphaned Active Children:** Soft-deleting a parent must not leave active children referencing a hidden parent.
- **Explicit `on_delete` Modes:**
  - `cascade_soft`: Soft-deleting the parent atomically soft-deletes child rows. Restoring the parent restores them.
  - `restrict` (default): Soft-deleting the parent aborts with an error if active child rows exist.
  - `set_null`: Sets child foreign key to `NULL`.

---

## 10. Fixed-Point Financial Precision (Zero Float Math)
- **Never Use IEEE 754 Floats:** Money and decimal fields are never manipulated via raw JavaScript floating-point numbers (`0.1 + 0.2`).
- **Exact Numeric Representation:** Stored as exact text strings or scaled integer minor units (cents/paise).
- **Arbitrary Precision Arithmetic:** All calculations use arbitrary-precision decimal operations with banker's rounding (`half_even`).

---

## 11. Idempotency Key Engine & Network Deduplication
- **`Idempotency-Key` Header:** All mutating HTTP endpoints (`POST`, `PUT`, `DELETE`) support unique client idempotency keys.
- **Network Retry Protection:** If a client retries a request after a network timeout, Nandi returns the cached response from `_nandi_idempotency_keys` without re-executing mutations.

---

## 12. Transactional Outbox Pattern (Dual-Write Defense)
- **Zero Event Loss:** Webhooks, audit events, and message queue tasks are written to `_nandi_outbox` inside the *same* atomic database transaction as the entity mutation.
- **At-Least-Once Delivery:** Dedicated background worker processes the outbox with exponential backoff retries, ensuring no event is lost if Node restarts.

---

## 13. Clustered Distributed Migration Locking
- **Zero Rolling Deployment Race Conditions:** In multi-container deployments (Kubernetes/ECS), only one instance can acquire `_nandi_migration_lock`.
- **Non-Blocking Wait:** Secondary instances wait for the schema version to match before accepting HTTP traffic.
- **Auto-Expiring Lease:** Deadlock-proof 5-minute lease expiration prevents permanent deployment lockup if the migration leader crashes.

