# 🛡️ NANDI Framework — Security & Hardening Architecture

> **Status:** Alpha (`v2.0.0-alpha.1`) — Not yet independently audited by a third-party firm.  
> **Live Audit & Gap Tracker:** See [`doc/SECURITY-STATUS.md`](SECURITY-STATUS.md) and [`doc/TRY-TO-BREAK-IT-CHECKLIST.md`](TRY-TO-BREAK-IT-CHECKLIST.md).

---

## 1. Threat Model & Implemented Mitigations

| Vulnerability | Attack Vector | Nandi Implemented Defense | Severity |
| :--- | :--- | :--- | :---: |
| **SQL Injection (SQLi)** | Malicious SQL in filters, sort, or query params | 100% parameterized queries across `SQLiteAdapter`, `PostgresAdapter`, and `MySQLAdapter`, plus strict column/operator whitelisting against compiled entity schemas (`core/schema/compiler.ts`). | 🔴 CRITICAL |
| **BOLA / IDOR** | Guessing record IDs in URLs (`/api/v1/:entity/:id`) | Row-Level Security (RLS) owner/tenant scoping and 5-tier RBAC checks in API handlers and MCP tools (`core/auth/rbac.ts`, `core/ai/mcp.ts`). | 🔴 CRITICAL |
| **Mass Assignment** | Sending extra fields (`role: "admin"`, `docstatus: 1`) | Strict `zod` schema compilation, `editable_by` field filtering, and `Repository.save()` forcing `docstatus = 0` on inserts and preserving `docstatus` on updates. | 🔴 CRITICAL |
| **Broken Authentication** | Brute-force, OTP replay, weak JWTs | Native `crypto.scryptSync` password hashing (`timingSafeEqual`), sliding-window rate limiting, `HS256` JWTs rejecting `alg: none`, and mandatory 32+ char `NANDI_JWT_SECRET` in production. | 🔴 CRITICAL |
| **SSRF** | Webhooks targeting `127.0.0.1`, `169.254.169.254`, or RFC 1918 IPs | Connection-time DNS resolution & IP pinning (`core/notifications/ssrf.ts`), blocking numeric/hex/octal IPs, IPv4-mapped IPv6, non-HTTP schemes, and private redirects. | 🔴 CRITICAL |
| **Payment & Webhook Forgery** | Unsigned/tampered gateway webhooks or replay | `timingSafeEqual` HMAC-SHA256 verification (Razorpay, Cashfree, Stripe with 300s timestamp tolerance), DB-backed `nandi_webhook_events` replay deduplication, and production `mock` block. | 🔴 CRITICAL |
| **Cross-Site Scripting (XSS)** | `<script>` tags stored in text fields | HTML entity escaping in Studio UI (`core/ui/generator.ts`) and print templates (`core/print/engine.ts`). | 🟠 HIGH |
| **Unauthenticated Admin Access** | Probing `/system/*` or pre-setup wizard takeover | Default-deny `requireAdmin()` on all `/api/v1/system/*` admin endpoints; Setup Wizard restricted to loopback/`NANDI_SETUP_TOKEN` before setup and locked (`403`) afterward. | 🟠 HIGH |
| **Audit Log Tampering** | Direct SQL edits or middle-row deletion | Tamper-evident SHA-256 hash-chained audit log (`prev_hash` + `hash`) verified via `GET /api/v1/system/audit/verify`. *(Tail truncation requires external hash anchoring.)* | 🟡 MEDIUM |

---

## 2. Cryptographic & Runtime Primitives

* **Password Hashing:** Native Node.js `crypto.scryptSync` with per-user random salt and `crypto.timingSafeEqual` verification (`core/auth/crypto.ts`).
* **Session & Customer Tokens:** `HS256` HMAC-SHA256 signed JWTs (`core/auth/token.ts`) with explicit `header.alg === 'HS256'` validation and expiration checks.
* **OTP Storage:** HMAC-SHA256 hashed 6-digit OTPs (`core/auth/otp.ts`) with normalized destinations, 3-attempt lockout, single-use deletion, and 5/hour cap per destination.
* **Audit Hash Integrity:** SHA-256 hash chaining (`prev_hash` → `hash`) over mutation payloads (`core/audit/tracker.ts`).

---

## 3. Verification Protocol

Automated security and invariant tests run via `npm test` (`npm run test:all`):
* [`tests/security-adversarial.test.ts`](../tests/security-adversarial.test.ts) — Payment webhooks & amounts, JWT `alg: none` & weak secrets, OTP normalization/race/cap, MCP RBAC under prompt injection, SSRF bypasses, default-deny admin route sweep, DocStatus bypasses, and audit row deletion/forgery.
* [`tests/production-readiness.test.ts`](../tests/production-readiness.test.ts) — Concurrent submit locking, bulk-save immutability, SSRF DNS rebinding/redirects, formula AST sandbox budgets, and PII erasure across primary/audit/outbox tables.
* [`tests/vertical-slice.test.ts`](../tests/vertical-slice.test.ts) — SQL injection & field/operator whitelist blocking.
