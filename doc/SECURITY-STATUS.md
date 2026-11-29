# NANDI Security Status & Audit Log

> **Status:** `v2.0.0-alpha.1` — **Not yet independently audited by a third-party security firm.**  
> **Philosophy:** Tested and fixed holes, openly described, build more trust than a vague claim of "secure."

---

## 1. Real Flaws Found & Fixed During Self-Audit

During our adversarial "Try to Break It" review (`doc/TRY-TO-BREAK-IT-CHECKLIST.md`), we found and fixed the following real security issues:

| Area | Vulnerability Found | Fix Applied | Verified By |
| :--- | :--- | :--- | :--- |
| **Setup Wizard (`10.10`)** | `POST /api/v1/system/wizard/complete` could be called repeatedly after setup to overwrite `usr_admin` and swap the database. | Locked wizard after first run (`wizard.completed = true` in `app.conf`); subsequent calls return `403 E_WIZARD_LOCKED`. | `tests/wizard.test.ts` |
| **System Endpoints (`2.10`, `10.11`)** | `/api/v1/system/database/switch`, `/database/test` (post-setup), `/audit/verify`, and `/cache/clear` lacked RBAC checks. | Enforced `requireAdmin()` (`401` unauthenticated, `403` non-admin). | `tests/database-switcher.test.ts` |
| **Payment Webhooks (`6.1–6.3`, `6.12`)** | Cashfree and Stripe `parseWebhook` returned `verified: true` without checking HMAC signatures; `/payments/webhook` returned `200` on `verified: false`; Razorpay `verifyPayment` crashed with `RangeError` on short signatures; `mock` gateway worked in production. | Implemented `timingSafeEqual` HMAC-SHA256 verification for Cashfree & Stripe, `401` rejection on invalid webhooks, `paymentId` replay deduplication, safe buffer length checks, and production block for `mock` gateway. | `tests/security-adversarial.test.ts` |
| **Payment Amounts (`6.6`)** | `POST /api/v1/payments/order` accepted negative amounts, `0`, `> 2` decimal places, and unbounded numbers. | Enforced finite positive amounts (`> 0`, `<= 10,000,000`, max 2 decimals). | `tests/security-adversarial.test.ts` |
| **JWT Verification (`4.2`, `4.5`)** | `verifyJwt` did not explicitly reject non-`HS256` headers (`alg: none`); `createServer` accepted placeholder/short secrets in production. | Explicitly rejects `header.alg !== 'HS256'`; production mode refuses placeholder or `< 32`-char `NANDI_JWT_SECRET`. | `tests/security-adversarial.test.ts` |
| **OTP Login (`5.5`, `5.6`)** | Phone/email formatting variants (`+91 98..` vs `+9198..`, uppercase emails) bypassed cooldown/lock; no hourly send cap; `resendCooldownSeconds: 0` fell back to `60`. | Added destination normalization, 5/hour rate cap per normalized destination, `??` nullish coalescing, and production secret check. | `tests/security-adversarial.test.ts` |
| **MCP RBAC (`9.2`)** | `describe_<entity>_schema` did not check `read` permissions on restricted entities. | Added `assertPermission(entity, 'read', ctx)` to schema inspection tools. | `tests/security-adversarial.test.ts` |
| **Audit Chain Ordering (`2.8`)** | Storage adapters lacked `readonly dialect`, causing SQLite audit inserts in the same millisecond to order by `timestamp` instead of `rowid`. | Added `readonly dialect` to `SQLiteAdapter`, `PostgresAdapter`, and `MySQLAdapter`. | `tests/enterprise-features.test.ts` |

---

## 2. What Is Covered by Automated Tests (`npm run test:all`)

* **DocStatus Immutability**: Draft → Submitted lock, bulk-save protection, concurrent submit mutual exclusion (`100` parallel attempts → 1 posting), and Amendment lineage (`tests/production-readiness.test.ts`).
* **Hash-Chained Audit Log**: SHA-256 chain linking (`prev_hash` + `hash`), middle-row SQL edit detection (`tests/enterprise-features.test.ts`).
* **Payments & Webhooks**: Missing/invalid/tampered signatures, replay detection, invalid amounts, production mock refusal (`tests/security-adversarial.test.ts`).
* **JWT & OTP**: `alg: none`, tampered payloads, expired/wrong-secret tokens, weak prod secrets, OTP destination normalization, brute-force lockout, concurrent OTP race, and hourly cap (`tests/security-adversarial.test.ts`).
* **SSRF Guard (`safeFetch`)**: Loopback, `169.254.169.254`, RFC 1918, decimal/hex/octal IPs, IPv4-mapped IPv6, DNS rebinding, private redirects, `file://`/`gopher://`/`ftp://`, and URL credentials (`tests/production-readiness.test.ts`, `tests/security-adversarial.test.ts`).
* **MCP AI Server**: Role-filtered tools, read/describe RBAC enforcement, limit capping, and untrusted-data wrapping (`tests/mcp-server.test.ts`, `tests/security-adversarial.test.ts`).
* **Formula Sandbox & PII Erasure**: Step-budget enforcement, prototype pollution resistance, and full PII erasure across primary/audit/outbox tables (`tests/production-readiness.test.ts`).

---

## 3. What Remains Untested or Open (Known Gaps)

1. **Multi-Database Live Parity**: `npm run test:all` runs against **SQLite** by default. PostgreSQL (`test:postgres`) runs in CI with a Postgres 16 container, and MySQL adapter tests (`mysql-adapter.test.ts`) currently validate DDL/quoting without a live MySQL server in `test:all`. Full adversarial parity against live PostgreSQL and MySQL instances is still pending.
2. **Audit Tail Truncation & DB-Direct Business Edits**: As documented in `README.md`, deleting the newest audit rows (tail truncation) or editing business tables directly in SQL is not prevented by the hash chain unless the latest hash is anchored outside the database.
3. **OTP Global / IP-Level Flood Protection**: Per-destination limits are enforced, but `X-Forwarded-For` / global SMS cost-abuse throttling is not yet implemented.
4. **Independent Third-Party Audit**: Not yet performed.
