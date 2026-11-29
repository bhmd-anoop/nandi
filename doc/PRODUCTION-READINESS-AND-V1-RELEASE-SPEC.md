# 🛡️ NANDI Framework — Production Readiness & Irreversible Invariants Spec

> **Version:** 1.0.0-rc  
> **Status:** Implemented & Verified in Core Microkernel  
> **Test Suite:** `npm run test:prod` (`tests/production-readiness.test.ts`)

---

## 1. Schema Versioning & Immutable Migrator Pipeline

### Problem
Without schema format versioning, any change to Nandi's metamodel specification in future releases breaks existing projects in the wild.

### Guarantee & Architecture
- Every entity schema declares `"schema_version": 1`.
- `$schema` is strictly an editor IDE autocomplete hint; it is **never** resolved or fetched over the network at boot.
- If an entity specifies an invalid or future `schema_version`, Nandi throws a structured `NandiDiagnosticError` with code `E_SCHEMA_UNSUPPORTED_VERSION` and a JSON pointer (`/schema_version`).
- `EntitySchemaMigrator` provides an immutable upgrade pipeline:
  $$\text{Raw Entity JSON (v1)} \xrightarrow{\text{migrator[1} \to \text{2]}} \text{Migrated Entity (v2)} \xrightarrow{\text{compileEntity}} \text{Runtime Entity}$$
- Released migration steps are frozen and fixture-tested.

---

## 2. Time, Timezones & Calendar Arithmetic

### Problem
Conflating "a calendar date" (e.g. Birth Date `1995-04-12`) with "a timestamp instant" (e.g. Blood Collection Timestamp `2026-10-16T12:00:00Z`) corrupts expiry rules when timezones or DST shift.

### Guarantee & Architecture
1. **Single Strict Storage Format:**
   - `date`: Calendar dates stored strictly as ISO-8601 calendar strings (`YYYY-MM-DD`). Timezone-free.
   - `datetime`: Stored strictly as **UTC ISO-8601** strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).
2. **Explicit Formula Functions:**
   - `add_days(d, n)`: Performs calendar date addition preserving the `YYYY-MM-DD` boundary without timezone skew.
   - `add_hours(instant, n)`: Adds exact hour durations to UTC timestamps.
   - `start_of_day(d)`: Returns `YYYY-MM-DDT00:00:00.000Z`.
   - `end_of_day(d)`: Returns `YYYY-MM-DDT23:59:59.999Z`.
   - `days_between(d1, d2)`: Returns integer day differences between calendar dates.

---

## 3. Document Lifecycle (DocStatus: Draft $\to$ Submitted $\to$ Cancelled $\to$ Amend)

### Problem
In business and healthcare ERPs, documents (Invoices, Blood Bag Issues, Purchase Orders) must **never** be silently mutated in-place after issuance.

### Guarantee & Architecture
Nandi implements the immutable 3-state document lifecycle when `docstatus_enabled: true`:

```text
                  POST /submit (atomically with _lock_version check)
  [0: Draft] ------------------------------------------------------------> [1: Submitted]
      ^                                                                            |
      | POST /amend                                                                | POST /cancel
      | (copies draft with amended_from = id)                                      v
  [New Draft 0] <---------------------------------------------------------- [2: Cancelled]
```

- **Draft (`docstatus = 0`):** Full updates and deletions permitted.
- **Submitted (`docstatus = 1`):** Core business fields are **permanently locked**. Attempted edits throw `E_DOCUMENT_ALREADY_SUBMITTED` (HTTP 422). Deletion is blocked (`E_CANNOT_DELETE_SUBMITTED_DOC`).
- **Allow-On-Submit Fields:** Specific operational fields declared with `allow_on_submit: true` (e.g. `notes`, `tracking_number`) may still be updated on submitted documents.
- **Cancelled (`docstatus = 2`):** Cancelled documents are permanently frozen (`E_DOCUMENT_CANCELLED`).
- **Amendment Lineage:** Amending creates a new draft with `amended_from: <original_id>`.

---

## 4. Formula Engine Sandboxing & DoS Prevention

### Problem
User-defined or AI-generated formula expressions (`total > limit`) could trigger CPU starvation (infinite loops) or prototype pollution attacks.

### Guarantee & Architecture
1. **Prototype Pollution Protection:** Property lookups for `__proto__`, `prototype`, and `constructor` throw immediate security violations.
2. **Execution Budget & Step Limit:** Each expression evaluation is strictly capped at `1,000` AST execution steps.
3. **Internal Time Check:** Every 50 steps, wall-clock time is inspected (`Date.now() - startTime > 30ms`); runaway evaluations are aborted.
4. **Input Size & Depth Limits:** Maximum formula length is capped at 4,096 characters; AST nesting depth is capped at 50 levels.

---

## 5. SSRF Outgoing Webhook Guard

### Problem
Outgoing webhook integrations can be exploited to probe internal network infrastructure, cloud metadata endpoints (`169.254.169.254`), or loopback services.

### Guarantee & Architecture
1. **DNS Pre-Resolution:** Hostnames are resolved to IP addresses *before* connecting.
2. **Strict Range Blocking:**
   - Loopback (`127.0.0.0/8`, `::1`)
   - Unspecified (`0.0.0.0/8`, `::`)
   - RFC 1918 Private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`)
   - Carrier-Grade NAT (`100.64.0.0/10`)
   - Link-local & Cloud Metadata (`169.254.0.0/16`, `fe80::/10`)
   - IPv4-Mapped IPv6 (`::ffff:127.0.0.1`, `::ffff:169.254.169.254`)
   - Unique Local IPv6 (`fc00::/7`)
3. Egress attempts to blocked addresses throw `E_SSRF_PROHIBITED` (HTTP 403).

---

## 6. Privacy, DPDP/GDPR Redaction & Blind Indexing

### Problem
Right-to-erasure (GDPR / DPDP Act) conflicts with database relational integrity (foreign keys) and unique constraints (e.g. unique phone/email).

### Guarantee & Architecture
1. **Pseudonymous Redaction Tokens:**
   - Unique PII fields are replaced with collision-resistant tokens (`anon_usr_7f8a9b...` or `anon_phone_...`).
   - Relational foreign keys and SQL unique constraints remain completely intact.
2. **HMAC Blind Indexing:**
   - Sensitive fields can be searched deterministically via HMAC-SHA256 digests (`computeBlindIndex`) without storing or leaking plaintext in search indexes or query logs.
3. **No False Claims:**
   - We avoid inaccurate terms like "crypto-shredding" when tenant-shared keys are used, and clearly document that healthcare records (e.g. blood bank donation logs) are subject to statutory medical retention periods that legally supersede erasure requests.
