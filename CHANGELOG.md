# Changelog

All notable changes to the NANDI Framework will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.0-alpha] - 2026-10-22

### Added
* **Architectural Superpower Matrix in Setup Wizard (`/studio/wizard`)**:
  * Added 5-step guided visual onboarding with 12 selectable modular plugins.
  * Added 1-click architectural presets (🚀 *Full Titan*, 🏢 *Enterprise SaaS*, 🛍️ *Fintech & Commerce*, ⚡ *Ultra-Lean Micro*, 🎨 *Clean Canvas*).
  * Added Live Architecture HUD with real-time RAM footprint calculation, dynamic tier indicators, and active endpoint matrix projection.
  * Adaptive gateway credential forms showing SMS and Payment configurations only when corresponding superpowers are enabled.
* **Tamper-Evident Hash-Chained Audit Log**:
  * SHA-256 hash chaining on all audit trail mutations (`prev_hash`, `hash`, `ORDER BY rowid`).
  * Instant tamper detection verification endpoint (`GET /api/v1/system/audit/verify`).
* **Observability & Health Probes**:
  * Native Prometheus metrics text exposition format (`GET /metrics`).
  * Kubernetes container probes (`GET /healthz` liveness, `GET /readyz` readiness with deep database ping and latency metrics).
* **Pluggable Caching Engine (`ICacheStore`)**:
  * In-memory LRU cache (`MemoryCacheStore`, with graceful fallback when `provider: 'redis'` is configured; external Redis driver is not bundled).
  * Automated repository cache eviction on entity `save`, `update`, `submit`, and `delete`.
* **Virtual & Computed Formula Fields**:
  * Sandboxed AST formula engine supporting stored calculations and dynamic `virtual: true` fields evaluated on the fly without database column overhead.
* **Multi-Database Storage Engine**:
  * Production certified adapters for SQLite (embedded WAL mode), PostgreSQL 15+ (connection pooling and advisory locks), and MySQL 8+ (InnoDB utf8mb4).
  * 1-click database connection tester (`POST /api/v1/system/database/test`) and live hot-swapping (`POST /api/v1/system/database/switch`).
* **Customer Phone & Email OTP Authentication**:
  * Cryptographic 6-digit OTP generation with sliding-window rate limiting, cooldowns, and single-use replay protection (`POST /api/v1/auth/otp/send`, `/verify`).
  * Issues 30-day signed customer JWT tokens.
* **Selectable SMS & Messaging Rails**:
  * Pluggable provider abstraction supporting MSG91 (India DLT), Twilio (Global E.164), Fast2SMS, and Dev Mock Sandbox.
* **Unified Payments Gateway**:
  * Integrated multi-gateway support for Razorpay (UPI QR), Cashfree PG, Stripe Global, and Dev Mock Sandbox with HMAC verification and webhook reconciliation.
* **Pure TypeScript Barcode & QR Code Engine**:
  * In-tree ISO/IEC 18004 QR codes and Code-128 linear barcode vector generation (`GET /api/v1/system/barcode`) with zero external canvas or binary dependencies.
* **Model Context Protocol (MCP) AI Tools Server**:
  * Standardized MCP server (`core/ai/mcp.ts`) exposing registered entities and workflows as structured tool calls for Claude Desktop, Gemini, and autonomous AI agents.
* **Dual-Mode Multi-Tenancy (`row_isolated` & `db_isolated`)**:
  * Configurable in `config/app.conf` (`[tenancy]` `mode = "row_isolated" | "db_isolated"`).
  * `row_isolated` enforces automatic `tenant_id` filtering/injection; `db_isolated` routes each tenant to its own database adapter via `TenantDatabaseManager` with LRU pool eviction, tenant-namespaced cache keys, and `GET/POST /api/v1/system/tenants` provisioning.
* **Demo Blood Centre Clinical Reference Case Study**:
  * Complete 12-entity medical workflow implementation demonstrating 5-gate mandatory TTI screening, donor deferral, and vein-to-vein traceability.

### Security
* Anti-SSRF guard with connection-time IP pinning blocking loopback, cloud metadata (`169.254.169.254`), and RFC 1918 subnets.
* AST formula sandbox with step-budget limits preventing prototype pollution and CPU exhaustion.
* Helpers for DPDP requirements: field-level PII marking (`pii: true`), pseudonymization helpers, and append-only audit trails.
