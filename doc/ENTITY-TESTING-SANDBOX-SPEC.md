# 🧪 NANDI Framework — "Test Entity Before Finalizing" (n8n-Style Dry Run)

> **Feature:** Interactive Schema Testing & Simulation Sandbox  
> **Inspired by:** n8n "Test step", Postman sandbox, and Retool query preview.  
> **Guarantee:** Zero risk to production databases. All tests run in an isolated in-memory transaction sandbox with automatic rollback.

---

## 1. Why This Exists

In traditional frameworks (Django, Rails, etc.), you write a model or migration, run `migrate`, and only discover issues (bad column types, broken constraints, or failing validations) **after it touches your real database**.

In **Nandi**, you can test an entity specification **before finalizing or saving it**:
1. You provide the **draft entity JSON**.
2. You provide an optional **mock sample record**.
3. Nandi simulates the entire lifecycle in memory:
   - Validates schema syntax.
   - Generates and previews the exact SQL DDL (`CREATE TABLE ...`).
   - Runs Zod validation on the mock record.
   - Performs a test insert into an isolated sandbox database.
   - Verifies all constraints and reports back the exact inserted record.
   - **Automatically rolls back — zero database footprint!**

---

## 2. Developer & UI Usage

### In the Nandi Studio Web UI (`/studio`)
Open **`http://localhost:8080/studio`** in your browser.

```text
┌───────────────────────────────────────────────┬───────────────────────────────────────────────┐
│  LEFT PANE: Draft Schema & Mock Input         │  RIGHT PANE: Live Dry-Run Sandbox Preview     │
├───────────────────────────────────────────────┼───────────────────────────────────────────────┤
│ 1. Draft Entity Specification (JSON):         │ 3. Dry-Run Sandbox Output:                    │
│    {                                          │    [ ✓ PASSED SANDBOX TEST ]                  │
│      "entity": "Supplier",                    │                                               │
│      "table_name": "suppliers",               │    [Transformed Record] [SQL DDL] [Raw JSON]  │
│      "fields": [...]                          │    ─────────────────────────────────────────  │
│    }                                          │    Simulated Database Insertion:              │
│                                               │    {                                          │
│ 2. Mock Sample Data (Test Payload):           │      "id": "test_1792077368347",              │
│    {                                          │      "name": "Acme Global Procurement",       │
│      "name": "Acme Global Procurement",       │      "contact_email": "supply@acme.com",      │
│      "contact_email": "supply@acme.com",      │      "rating": 5,                             │
│      "rating": 5                              │      "annual_contract_value": 150000          │
│    }                                          │    }                                          │
│                                               │                                               │
│  [ ▶ Test Entity (Dry Run) ]                  │    ✓ Auto-Rollback: Zero records written to   │
│  [ 💾 Save & Finalize Entity ]                │      the production database.                 │
└───────────────────────────────────────────────┴───────────────────────────────────────────────┘
```

- Click **"▶ Test Entity (Dry Run)"** (Orange Button):
  - Sends draft schema and sample mock data to `/api/v1/system/test-entity`.
  - If valid: Shows a green badge (`✓ PASSED SANDBOX TEST`), unlocks the **"💾 Save & Finalize"** button, shows the transformed record, and previews the exact generated `CREATE TABLE` DDL.
  - If invalid: Shows a red badge (`✕ SIMULATION FAILED`), disables the finalize button, and renders pinpoint diagnostic error frames with suggestions.

---

### Via CLI
```bash
nandi entity:test modules/crm/entities/customer.json --mock='{"name": "Acme", "email": "info@acme.com"}'
```

---

### Via HTTP API
```http
POST /api/v1/system/test-entity
Content-Type: application/json

{
  "spec": {
    "entity": "Supplier",
    "table_name": "suppliers",
    "fields": [
      { "key": "name", "type": "string", "required": true },
      { "key": "email", "type": "email", "required": true }
    ]
  },
  "sampleRecord": {
    "name": "Global Supplies Ltd",
    "email": "procurement@globalsupplies.com"
  }
}
```

### Sample Output Response:
```json
{
  "status": "passed",
  "entity": "Supplier",
  "tableName": "suppliers",
  "generatedDDL": "CREATE TABLE \"suppliers\" (\"id\" TEXT PRIMARY KEY, \"name\" TEXT NOT NULL, \"email\" TEXT NOT NULL)",
  "sampleValidation": {
    "valid": true,
    "validatedData": {
      "id": "test_1792077368347",
      "name": "Global Supplies Ltd",
      "email": "procurement@globalsupplies.com"
    }
  },
  "dryRunDB": {
    "success": true,
    "insertedRecord": {
      "id": "test_1792077368347",
      "name": "Global Supplies Ltd",
      "email": "procurement@globalsupplies.com"
    },
    "autoRollback": true
  }
}
```

---

## 3. Implementation Code

- **Engine:** [`core/schema/sandbox.ts`](../core/schema/sandbox.ts)
- **Tests:** [`tests/entity-sandbox.test.ts`](../tests/entity-sandbox.test.ts)  
  Command to run: `npm run test:sandbox`
