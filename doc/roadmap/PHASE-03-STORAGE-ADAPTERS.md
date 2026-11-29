# Phase 03: Universal Storage & Pluggable Database Adapters

> **Status:** 🟢 COMPLETED (100%)  
> **Dependency:** Phase 01, Phase 02

---

## 🎯 Objective
Implement a multi-dialect database layer where developers can choose SQLite, PostgreSQL, MySQL/MariaDB, or MSSQL via a single connection string without touching application code.

---

## 📋 Granular Task Checklist

- [x] **3.1 Universal Adapter Contract (`IDatabaseAdapter`)**
  - Define core interface methods:
    - `connect()`, `disconnect()`, `healthCheck()`
    - `syncTable(entity)`: Auto-migration engine
    - `findMany(entity, options)`, `findById(entity, id)`, `count(entity, options)`
    - `create(entity, data)`, `bulkSave(entity, items, options)`
    - `update(entity, id, data, options)`, `softDelete(entity, id, deletedBy)`, `hardDelete(entity, id)`
    - `transaction(callback)`, `raw(sql, params)`
- [x] **3.2 SQLite Adapter (Zero-Setup)**
  - Backed by native `node:sqlite`
  - Handles local file databases with automatic parent directory creation and in-memory databases (`:memory:`)
  - Full support for optimistic locking CAS, nested savepoint transactions, and partial unique indexes
- [x] **3.3 PostgreSQL Adapter (Enterprise Grade)**
  - Dynamic import of `pg` to keep core zero-dependency when using SQLite
  - Explicit diagnostic emission (`E_STORAGE_MISSING_DRIVER`) when `pg` package is missing
  - Full support for `JSONB` columns, `NUMERIC(18,4)`, optimistic locking, savepoint transactions, and partial unique indexes
- [x] **3.4 Storage Factory (`createDatabaseAdapter`)**
  - Resolves `:memory:`, `sqlite://...`, `postgres://...`, and `postgresql://...`
  - Diagnostic error emission for unsupported dialects (`E_STORAGE_UNSUPPORTED_DIALECT`)
- [x] **3.5 Automated Schema Synchronizer (Auto-DDL)**
  - Compares registered entity fields against existing table columns on startup
  - Runs safe `CREATE TABLE` and `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL` automatically
  - Generates zero migration boilerplate for developers

---

## 🔍 Verification & Acceptance Criteria
- Same entity test suite runs green against both SQLite and PostgreSQL.
- Adding a new field to an entity JSON automatically alters the underlying database table upon framework restart.
