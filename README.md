<img src="assets/nandi_logo.jpg" alt="NANDI Framework" width="84" align="right" />

# NANDI

**Build business apps where records can't be quietly changed, and every change is tracked.**

NANDI is a TypeScript framework. You describe your data in a small JSON file, and NANDI gives you a database table, a REST API, an admin screen, user permissions, and a tamper-evident history of every change.

[![Node Version](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen.svg)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![CI](https://github.com/bhmd-anoop/nandi/actions/workflows/ci.yml/badge.svg)](https://github.com/bhmd-anoop/nandi/actions/workflows/ci.yml)

> **Alpha software.** Things may change, and the security features have not been independently audited. Please review them yourself before using NANDI with real patient, financial, or payment data. See [`doc/SECURITY-STATUS.md`](doc/SECURITY-STATUS.md) for what has been tested, fixed, and what remains open.

<!-- TODO: add a short GIF here: save a JSON file -> admin screen and API appear -->

---

## The problem it solves

In many apps, anyone with access can edit or delete a record, and nobody can prove what it looked like before.

That is a problem for things like:

* a blood bank (which donor gave which unit, and what tests were done?)
* a loan or insurance system (what was approved, by whom, and when?)
* a clinic or lab (what did the report say when it was signed off?)
* a school or college ERP (what fees were paid, and what did a mark sheet say before re-evaluation?)

NANDI is built for apps like these.

---

## How it works (3 ideas)

**1. Describe your data once.** Write a JSON file listing your fields. NANDI creates the table, the API, the forms, and the validation.

**2. Records have a life cycle.** A record starts as a **Draft** and can be edited freely. Once someone **Submits** it, it is locked. To fix a mistake you **Cancel** it or create an **Amendment**. The original is never silently overwritten.

> *Example:* a submitted lab report cannot be edited. You amend it, and both versions stay on record.

**3. Every change is logged and chained.** Each log entry includes a fingerprint (a SHA-256 hash) of the one before it. If someone edits or removes an old entry directly in the database, the chain breaks and NANDI can detect it.

This detects tampering. It does not prevent someone with database access from making changes. For stronger protection, save the latest chain hash somewhere outside the database from time to time.

---

## Try it in 2 minutes

You need: **Node.js 22 or newer**.

```bash
git clone https://github.com/bhmd-anoop/nandi.git
cd nandi
npm install
npm run build
npm run dev
```

Then open [http://localhost:8080/studio](http://localhost:8080/studio).

Add your first record type. Create `modules/clinical/entities/patient.json`:

```json
{
  "$schema": "../../../schema/entity.schema.json",
  "entity": "Patient",
  "module": "Clinical",
  "table_name": "clinical_patients",
  "docstatus_enabled": true,
  "fields": [
    { "key": "full_name", "label": "Full Name", "type": "string", "required": true },
    { "key": "dob", "label": "Date of Birth", "type": "date", "required": true },
    { "key": "phone", "label": "Phone", "type": "phone", "pii": true }
  ]
}
```

Restart the server. You now have a Patient form in Studio and a working REST API. See the API description at [http://localhost:8080/api/v1/openapi.json](http://localhost:8080/api/v1/openapi.json).

`docstatus_enabled` turns on the Draft / Submit / Cancel life cycle. `pii: true` marks a field as personal data, so it can be handled with extra care.

Before real use, set your own secret via `NANDI_JWT_SECRET` (or under `[auth]` in `config/app.conf`):

```ini
[auth]
# generate one with: openssl rand -hex 32
jwt_secret = "replace-me"
```

---

## What you get

| You want | NANDI gives you |
| :--- | :--- |
| **A quick backend** | Tables, REST API, validation, and an admin screen from one JSON file |
| **Safe records** | Draft, Submit, Cancel, and Amend, with locked submitted records |
| **Accountability** | A hash-chained audit log you can verify at `/api/v1/system/audit/verify` |
| **Access control** | 5 roles (Admin, Manager, User, Read Only, Guest) with per-field rules |
| **Multi-tenancy** | Choose row-level (`row_isolated`) or separate database per tenant (`db_isolated`) in `config/app.conf` |
| **Your choice of database** | SQLite (default), PostgreSQL (`npm install pg`), or MySQL (`npm install mysql2`) |
| **Built for India** | UPI QR codes, Razorpay, MSG91 SMS, OTP login, and personal-data helpers for DPDP |
| **AI-ready** | A built-in MCP server so AI assistants can use your data with permissions and an audit trail |

More detail on each is in [`docs/`](docs/index.html).

---

## Using AI with NANDI

AI assistants can now read and change business data, which makes permissions and history more important. NANDI's MCP server lets an AI tool (like Claude Desktop) work with your records through the same rules as any user:

* it can only do what its role allows
* it can create a Draft, and a human can review and submit it
* every action is recorded in the audit log

---

## Who it's for

**Good fit:** apps where records must be approved, locked, and traceable, such as clinics, labs, blood banks, school and college ERPs, lending, insurance, and compliance tools. Also good if you want India-specific integrations.

**Not a good fit:** blogs, marketing sites, or apps that need a stable, audited platform today. NANDI is also a backend: you build the customer-facing app yourself with React, Flutter, or similar.

---

## Example: a blood bank

[`examples/blood-bank/`](examples/blood-bank/README.md) shows a complete 12-record-type blood bank with a required five-test screening check before any unit is cleared, and a trail from donor to patient.

It uses made-up data and is not certified medical software. Check your local regulations before any clinical use.

---

## Speed

On one MacBook (Apple silicon, Node 22, SQLite), NANDI streamed 1,000,000 records at about 374,000 records per second, with peak memory around 82 MB. This is a single run and results vary by machine. Run it yourself with `npm run benchmark:1m`. Details are in [`doc/BENCHMARK-1M-REPORT.md`](doc/BENCHMARK-1M-REPORT.md).

---

## What's next

* Move the MCP server into its own package (`@nandi/mcp`)
* Independent security review
* A visual workflow designer
* More database adapters

---

## Contributing and security

* Want to help? Read [`CONTRIBUTING.md`](CONTRIBUTING.md).
* Found a security problem? Please report it privately using [`SECURITY.md`](SECURITY.md).
* Release notes: [`CHANGELOG.md`](CHANGELOG.md).

---

## License

MIT. See [`LICENSE`](LICENSE).
