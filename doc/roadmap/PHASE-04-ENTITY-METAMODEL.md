# Phase 04: Entity Specification & Schema Metamodel

> **Status:** 🟢 COMPLETED (100%)  
> **Dependency:** Phase 01

---

## 🎯 Objective
Create the metadata engine that parses entity JSON/YAML specifications, registers fields, executes validation via Zod, evaluates formulas, and drives the entire database, API, and UI automatically.

---

## 📋 Granular Task Checklist

- [x] **4.1 Entity Schema Definition Spec**
  - Implement parser for `entity.json` files
  - Required top-level attributes: `entity`, `label`, `module`, `table_name`, `fields`, `permissions`, `settings`
- [x] **4.2 Complete 20+ Field Types Support**
  - Text types: `string`, `text`, `richtext`
  - Numeric types: `number`, `decimal`, `currency`
  - Temporal types: `date`, `datetime`, `time`
  - Contact types: `email`, `phone`, `url`
  - Selection types: `select`, `multi_select`, `badge`
  - Relational types: `relation` (foreign key), `sub_collection` (child table)
  - Asset types: `file`, `image`
  - Advanced types: `color`, `geo`, `json`, `vector`
- [x] **4.3 Runtime Zod Schema Generator**
  - Dynamically compile any `entity.json` into a strict TypeScript Zod schema for backend payload validation.
- [x] **4.4 Computed & Formula Fields Engine**
  - Safe, sandboxed tokenizer and recursive-descent expression evaluator (no `eval` / `new Function`).
  - Supports arithmetic (`+`, `-`, `*`, `/`, `%`, `^`), comparison, logical, ternary (`? :`), and math functions (`round`, `floor`, `ceil`, `min`, `max`, `coalesce`, `concat`).
  - Automatically evaluated on `Repository.save()` and re-evaluated on `Repository.update()`.
- [x] **4.5 Dynamic Field Extensions (Custom Fields)**
  - `extendEntity(baseSpec, extensions)` with `custom: true` tagging and collision detection (`E_SCHEMA_DUPLICATE_FIELD_KEY`).

---

## 🔍 Verification & Acceptance Criteria
- Registering full entity with 24 field types produces a working Zod validator that rejects invalid formats and missing required fields.
- Computed fields accurately evaluate calculations on record save and re-evaluate on update.
- Dynamic field extensions merge and persist without modifying core entity definitions.
