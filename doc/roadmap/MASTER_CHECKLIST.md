# 🐂 NANDI Framework — Master Roadmap & Task Tracker

> **"Define. Drop. Play."** 
> The metadata-driven, Plug & Play application framework built on modern TypeScript.

![Nandi Logo](../../assets/nandi_logo.jpg)

---

## 🎯 Master Progress Tracker

| Phase | Phase Name | Focus Area | Status | Progress | Task File |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **01** | **Foundation & Thin Slice** | Package layout, config loader, compiled entity, bulk/streaming SQLite, 1M benchmark | 🟢 COMPLETED | 100% | [PHASE-01-FOUNDATION.md](PHASE-01-FOUNDATION.md) |
| **02** | **Unix Config Engine** | `app.conf` parser, cascading overrides, hot-reloading | 🟢 COMPLETED | 100% | [PHASE-02-CONFIG-ENGINE.md](PHASE-02-CONFIG-ENGINE.md) |
| **03** | **Pluggable Storage Layer** | `IDatabaseAdapter`, SQLite, PostgreSQL, MySQL, auto-DDL | 🟢 COMPLETED | 100% | [PHASE-03-STORAGE-ADAPTERS.md](PHASE-03-STORAGE-ADAPTERS.md) |
| **04** | **Entity Metamodel** | JSON schema specs, 20+ field types, Zod validation | 🟢 COMPLETED | 100% | [PHASE-04-ENTITY-METAMODEL.md](PHASE-04-ENTITY-METAMODEL.md) |
| **05** | **Auto-CRUD API Engine** | Fastify/Hono endpoints, filtering, OpenAPI, API-only mode | 🟢 COMPLETED | 100% | [PHASE-05-AUTO-API-ENGINE.md](PHASE-05-AUTO-API-ENGINE.md) |
| **06** | **Auth, Security & RBAC** | Multi-provider auth, JWT/sessions, 5-level RBAC, RLS | 🟢 COMPLETED | 100% | [PHASE-06-AUTH-SECURITY-RBAC.md](PHASE-06-AUTH-SECURITY-RBAC.md) |
| **07** | **4-Layer Business Logic** | Declarative rules, hooks, form variants, project overrides | 🟢 COMPLETED | 100% | [PHASE-07-BUSINESS-LOGIC-LAYERS.md](PHASE-07-BUSINESS-LOGIC-LAYERS.md) |
| **08** | **Workflow & State Machine** | Transition guards, role checks, actions, audit logs | 🟢 COMPLETED | 100% | [PHASE-08-WORKFLOW-STATE-MACHINE.md](PHASE-08-WORKFLOW-STATE-MACHINE.md) |
| **09** | **Async Jobs & Cron** | Task queue (Memory/BullMQ), cron scheduler, retries | 🟢 COMPLETED | 100% | [PHASE-09-JOBS-AND-CRON.md](PHASE-09-JOBS-AND-CRON.md) |
| **10** | **Audit Trail & Data Tools** | Diff tracker, version restore, CSV/Excel import/export, PDF | 🟢 COMPLETED | 100% | [PHASE-10-AUDIT-DATA-TOOLS.md](PHASE-10-AUDIT-DATA-TOOLS.md) |
| **11** | **WebSockets, Search & Alerts**| Live pub/sub, Cmd+K universal search, notification channels | 🟢 COMPLETED | 100% | [PHASE-11-WEBSOCKET-SEARCH-NOTIFS.md](PHASE-11-WEBSOCKET-SEARCH-NOTIFS.md) |
| **12** | **Admin Console UI** | Dynamic forms, TanStack data grid, settings panel | 🟢 COMPLETED | 100% | [PHASE-12-ADMIN-CONSOLE-UI.md](PHASE-12-ADMIN-CONSOLE-UI.md) |
| **13** | **Multi-Tenancy & i18n** | Row/DB tenancy, multi-language, currency & timezones | 🟢 COMPLETED | 100% | [PHASE-13-TENANCY-AND-I18N.md](PHASE-13-TENANCY-AND-I18N.md) |
| **14** | **Developer CLI & DevOps** | `nandi` CLI, test harness, Docker, backup & restore | 🟢 COMPLETED | 100% | [PHASE-14-CLI-TESTING-DEVOPS.md](PHASE-14-CLI-TESTING-DEVOPS.md) |
| **PROD** | **Production Invariants & Hardening** | 7 Irreversible Invariant Guarantees, SSRF connection pinning, docstatus, calendar math, PII erasure | 🟢 COMPLETED | 100% | [PRODUCTION-READINESS-AND-V1-RELEASE-SPEC.md](../PRODUCTION-READINESS-AND-V1-RELEASE-SPEC.md) |
| **EXT-01** | **File Storage & Attachments** | Streaming multipart parser, path traversal defense, SHA-256 deduplication, `/api/v1/files/upload` | 🟢 COMPLETED | 100% | [core/storage/files.ts](../../core/storage/files.ts) |
| **EXT-02** | **Declarative Print Formats** | High-fidelity printable vouchers, `@page` print CSS, document data binding, `/print` endpoint | 🟢 COMPLETED | 100% | [core/print/engine.ts](../../core/print/engine.ts) |
| **EXT-03** | **Declarative Reporting** | SQL aggregations (`sum`, `count`), dimension grouping, summary totals, RFC 4180 CSV export | 🟢 COMPLETED | 100% | [core/reports/engine.ts](../../core/reports/engine.ts) |
| **EXT-04** | **Model Context Protocol (AI)**| Anthropic MCP JSON-RPC 2.0 (`/api/v1/mcp`) & SSE (`/api/v1/mcp/sse`), prompt injection defense | 🟢 COMPLETED | 100% | [core/ai/mcp.ts](../../core/ai/mcp.ts) |
| **EXT-05** | **MySQL & MariaDB Adapter** | InnoDB utf8mb4 DDL, keyset streaming, SAVEPOINT transactions, `mysql://` driver support | 🟢 COMPLETED | 100% | [core/storage/mysql.ts](../../core/storage/mysql.ts) |

---

## 🗂️ Project Directory Structure

```text
/Users/anoop/Documents/www/nandi/
├── README.md # Master Project Overview
├── assets/
│ └── nandi_logo.jpg # Authentic Indian Monolithic Nandi Mark
├── config/
│ └── app.conf # Master Unix-style configuration file
├── core/ # Framework Core Engine
├── doc/ # All Documentation & Task Tracking
│ ├── Framework-Architecture-Document.md
│ └── roadmap/ # Granular Phase Task Files (01 to 14)
└── modules/ # Self-contained Plug & Play modules
```
