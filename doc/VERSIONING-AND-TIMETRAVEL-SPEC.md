# 🕰️ NANDI Framework — 3-Tier Versioning & Time-Travel Specification

> **Purpose:** Guarantee backward compatibility, audit compliance, and historical accuracy when business rules, forms, and schemas evolve.

---

## 1. The 3 Tiers of Versioning

| Tier | What Gets Versioned | Storage / Mechanism | Benefit |
| :--- | :--- | :--- | :--- |
| **Tier 1: Record Data** | Every data mutation | `_version` integer on record + immutable `_nandi_history` snapshots | Full audit history, side-by-side diffs, and 1-click version restore. |
| **Tier 2: Form & Schema** | Field lists, layouts, data types | SemVer in `entity.json` (`v1.0.0`, `v2.0.0`) | Old records open in the layout they were created in. Zero broken foreign APIs. |
| **Tier 3: Business Rules** | Formulas, tax rates, approval policies | Temporal date-ranged rule matrices (`effectiveFrom` / `effectiveUntil`) | Historic records calculate with the rules active on their creation date. |

---

## 2. Record Versioning & Rollback API

### Automatic Record Metadata
Every record automatically tracks:
- `_version`: Monotonically increasing integer (1, 2, 3...)
- `_schema_version`: SemVer string of the entity schema at time of creation (`"1.2.0"`)
- `_updated_by`: User ID of the editor
- `_updated_at`: Timestamp of mutation

### Rollback API Endpoint
```http
POST /api/v1/:entity/:id/rollback
Content-Type: application/json

{
  "target_version": 2,
  "reason": "Reverting accidental price change made by sales rep"
}
```

---

## 3. Schema & Form Evolution Rules

1. **Non-Breaking Changes (Minor Version Bump - e.g. v1.1.0):**
   - Adding a new optional / nullable field.
   - Adding a new index or search tag.
   - Adding a new validation option to a dropdown.
2. **Breaking Changes (Major Version Bump - e.g. v2.0.0):**
   - Dropping a field (requires deprecation notice).
   - Changing a field type (e.g. `string` to `number`).
   - Renaming a field (requires `"renamed_from"` mapping).
3. **Upcasting Schema Transformers:**
   When an old `v1` record is read through a `v2` API, Nandi runs an upcaster function:
   ```typescript
   export const upcasters = {
     '2.0.0': (v1Record) => ({
       ...v1Record,
       gstin: v1Record.gstin || 'NOT_APPLICABLE',
       e_way_bill_no: null
     })
   };
   ```

---

## 5. Developer Instant Version Shifting (At Any Time)

Developers can shift an entity, module, or query to **any compiled version at any second** across 5 touchpoints:

### 1. In TypeScript Code (`repo.version('1.0.0')`)
```typescript
const invoiceRepo = app.entity('Invoice'); // Defaults to active v2.0.0

// Instantly shift to v1.0.0 at runtime:
const legacyRepo = invoiceRepo.version('1.0.0');

// All validators, whitelists, and queries now run strictly under v1 rules:
const legacyInvoice = legacyRepo.findMany({ limit: 10 });
await legacyRepo.save(legacyRecord);
```

### 2. Via HTTP Header (Per-Request Shift)
External partners or legacy mobile apps can request their exact version contract:
```http
GET /api/v1/invoices/101
X-Nandi-Version: 1.0.0
```

### 3. Via `app.conf` (Project-Wide Pinning)
In `config/app.conf`:
```ini
[versions]
Invoice = "1.0.0"     # Pins Invoice to v1.0.0 across the whole project
```

### 4. Via CLI
```bash
# Shift active schema version for an entity:
nandi entity:checkout Invoice 1.0.0
```

### 5. In Nandi Studio UI (`/studio`)
- Dropdown selector: `[ Version: 1.0.0 ▼ ]`
- Switches forms, validation rules, and DDL previews live in the browser!

---

## 6. Verification Test

Run the automated test suite:
```bash
npm run test:version
```
