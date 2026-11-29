# 🚨 NANDI Framework — "Great Errors" & Diagnostic Specification

> **Principle:** When a rule, schema, or query is wrong, Nandi says **exactly which file, field, and why**, with actionable fixes. Good errors are a large part of "easy".

---

## 1. Anatomy of a Nandi Diagnostic Error

Every error raised by the framework produces a structured, human-readable terminal and JSON output:

```text
🚨 [Nandi SCHEMA Error] Invalid field type "currensy" on field "price" at modules/inventory/entities/product.json

  Entity:   Product
  Field:    price

  Why:      "currensy" is not a recognized Nandi field type.
  Fix:      Did you mean: "currency"?
  Allowed:  string, text, richtext, number, decimal, currency, boolean, date, datetime, email, phone, select, badge, relation, sub_collection, json
```

### Key Elements of Every Diagnostic

| Element | Description | Example |
| :--- | :--- | :--- |
| **Category** | Origin of the failure | `SCHEMA`, `BUSINESS_RULE`, `QUERY`, `CONFIG`, `PERMISSION` |
| **File & Location** | Exact file path and line number | `modules/crm/entities/customer.json:14:5` |
| **Entity & Field** | The specific model and attribute | `Entity: Customer`, `Field: credit_limit` |
| **Why** | Clear, non-technical explanation | *"Cannot filter on 'emaiil' because it does not exist on entity 'User'."* |
| **Fix / Suggestion** | Levenshtein fuzzy match | *"Did you mean: 'email'?"* |
| **Allowed Options** | Whitelist of permitted values | `Allowed: string, text, number, currency, ...` |

---

## 2. Business Logic Rule Errors (`abort()`)

When custom business logic in a lifecycle hook fails (e.g. credit limit check), developers throw structured errors rather than generic runtime strings:

```typescript
// Inside modules/billing/logic/invoice.logic.ts:
beforeCreate: async ({ record, user, abort }) => {
  if (record.total_amount > customer.credit_limit) {
    abort({
      rule: 'ValidateCustomerCreditLimit',
      field: 'total_amount',
      why: `The total invoice amount ($${record.total_amount}) exceeds the customer's available credit ($${customer.credit_limit}).`,
      suggestion: 'Request CFO credit override approval or reduce the order quantity.'
    });
  }
}
```

### Formatted Output:
```text
🚨 [Nandi BUSINESS_RULE Error] Customer credit limit exceeded

  Entity:   Invoice
  Field:    total_amount
  Rule:     ValidateCustomerCreditLimit

  Why:      The total invoice amount ($75,000) exceeds the customer's available credit ($50,000).
  Fix:      Request CFO credit override approval or reduce the order quantity.
```

---

## 3. Query & Whitelist Errors (Anti-Leak)

When a client sends an invalid or unwhitelisted query parameter:

```text
🚨 [Nandi QUERY Error] Unwhitelisted filter field: "emaiil"

  Entity:   User
  Field:    emaiil

  Why:      Cannot filter on "emaiil" because it does not exist on entity "User".
  Fix:      Did you mean: "email"?
  Allowed:  id, created_at, updated_at, username, email
```

---

## 4. Verification

Test suite: [`tests/diagnostics.test.ts`](../tests/diagnostics.test.ts)  
Command: `npm run test:diag`
