# Framework Architecture Document

> **Version:** 1.0 (Draft)
> **Date:** October 15, 2026
> **Status:** Design Phase (Historical Blueprint)
>
> **Note:** This is an early design-phase blueprint. The actual `v2.0.0-alpha.1` implementation uses Node's built-in `http` server, `zod`, native parameterized database adapters (`SQLiteAdapter`, `PostgresAdapter`, `MySQLAdapter`), `crypto.scryptSync` + `HS256` JWTs, and a built-in server-rendered Studio UI rather than Fastify/Hono, Kysely, BullMQ, or React/Tailwind.

---

## Table of Contents

1. [Vision & Philosophy](#1-vision--philosophy)
2. [Architecture Overview](#2-architecture-overview)
3. [Tech Stack](#3-tech-stack)
4. [Configuration System (Unix-Style)](#4-configuration-system-unix-style)
5. [Plug & Play Module System](#5-plug--play-module-system)
6. [Entity / Schema System](#6-entity--schema-system)
7. [Pluggable Database Layer](#7-pluggable-database-layer)
8. [Auto-Generated API Engine](#8-auto-generated-api-engine)
9. [Business Logic Architecture](#9-business-logic-architecture)
10. [Workflow & State Machine Engine](#10-workflow--state-machine-engine)
11. [Authentication & Security](#11-authentication--security)
12. [Role-Based Access Control (RBAC)](#12-role-based-access-control-rbac)
13. [UI Layer (Auto-Generated Admin Console)](#13-ui-layer-auto-generated-admin-console)
14. [Background Jobs & Cron](#14-background-jobs--cron)
15. [Audit Trail & History](#15-audit-trail--history)
16. [Notifications & Webhooks](#16-notifications--webhooks)
17. [Reporting & Dashboards](#17-reporting--dashboards)
18. [Data Import / Export](#18-data-import--export)
19. [Print & PDF Generation](#19-print--pdf-generation)
20. [Multi-Tenancy](#20-multi-tenancy)
21. [Multi-Language (i18n) & Regional Formatting](#21-multi-language-i18n--regional-formatting)
22. [Caching Layer](#22-caching-layer)
23. [Real-Time (WebSockets)](#23-real-time-websockets)
24. [Universal Search](#24-universal-search)
25. [Developer CLI](#25-developer-cli)
26. [Testing Framework](#26-testing-framework)
27. [Deployment & DevOps](#27-deployment--devops)
28. [Backup & Restore](#28-backup--restore)
29. [Module Marketplace / Registry](#29-module-marketplace--registry)
30. [Roadmap & Phased Implementation](#30-roadmap--phased-implementation)

---

## 1. Vision & Philosophy

### The Problem
We have built many applications over time. Each one required:
- Repeated boilerplate (Auth, CRUD, Forms, Permissions, File Uploads).
- Custom controllers, migrations, and UI for every new table.
- Inconsistent patterns across projects.

### The Solution
Build an **opinionated, metadata-driven, Plug & Play framework** where:
- You **define the business requirement** (as a JSON/YAML spec).
- You **drop it into a module folder**.
- The framework **auto-generates** the database tables, REST APIs, admin forms, data grids, permissions, and audit logs.
- You only write code for **custom business logic** — everything else is handled by the engine.

### Core Principles

| Principle | Description |
| :--- | :--- |
| **Plug & Play** | Drop a module folder → everything activates automatically. |
| **Convention Over Configuration** | Sensible defaults for everything. Override only when needed. |
| **Schema-Driven** | A single entity definition drives the DB, API, UI, and permissions. |
| **Unix Philosophy** | Plain-text config files (`app.conf`). One line change = system-wide effect. |
| **Headless-First** | The core is always a pure API engine. The UI is an optional plugin. |
| **Pluggable Everything** | Database, auth provider, file storage, and cache are all swappable adapters. |

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                       FRAMEWORK LAYERS                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │  CONFIG LAYER                                                 │  │
│  │  app.conf → Cascading Overrides → ENV Variables               │  │
│  └───────────────────────────────┬───────────────────────────────┘  │
│                                  │                                  │
│  ┌───────────────────────────────▼───────────────────────────────┐  │
│  │  SECURITY LAYER                                               │  │
│  │  Auth (JWT/Session/OAuth) → RBAC → Rate Limiting → 2FA       │  │
│  └───────────────────────────────┬───────────────────────────────┘  │
│                                  │                                  │
│  ┌───────────────────────────────▼───────────────────────────────┐  │
│  │  CORE ENGINE                                                  │  │
│  │  Entity System → Auto-CRUD API → Validation (Zod) → Hooks    │  │
│  └───────────────────────────────┬───────────────────────────────┘  │
│                                  │                                  │
│  ┌───────────────────────────────▼───────────────────────────────┐  │
│  │  STORAGE LAYER                                                │  │
│  │  DB Adapter (Postgres/MySQL/SQLite) → File Storage → Cache    │  │
│  └───────────────────────────────┬───────────────────────────────┘  │
│                                  │                                  │
│  ┌───────────────────────────────▼───────────────────────────────┐  │
│  │  ASYNC LAYER                                                  │  │
│  │  Job Queue → Cron Scheduler → WebSocket → Webhook Dispatcher  │  │
│  └───────────────────────────────┬───────────────────────────────┘  │
│                                  │                                  │
│  ┌───────────────────────────────▼───────────────────────────────┐  │
│  │  UI LAYER (Optional)                                          │  │
│  │  Admin Console → Dynamic Forms → Data Grids → Dashboards     │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Language** | TypeScript (End-to-End) | Single language for backend + frontend. Shared types and validation. |
| **Runtime** | Node.js (or Bun) | Mature ecosystem, native dynamic module loading. |
| **HTTP Server** | Fastify or Hono | 3x–5x faster than Express, built for plugin architectures. |
| **Validation** | Zod | Single schema definition validates backend, generates API docs, and validates frontend forms. |
| **Database Query** | Kysely | Type-safe, multi-dialect SQL query builder (Postgres, MySQL, SQLite, MSSQL). |
| **Frontend** | React / Vue / Svelte (Developer's choice) | The admin UI is a separate, optional package. Teams pick their preferred framework. |
| **UI Components** | TanStack Table + shadcn/ui (or equivalent) | Headless, accessible, enterprise-grade data grid and form components. |
| **Styling** | Tailwind CSS | Utility-first, consistent design system. |
| **Job Queue** | BullMQ (Redis-backed) or in-memory for dev | Reliable async job processing with retries, scheduling, and monitoring. |

---

## 4. Configuration System (Unix-Style)

### Design Philosophy
Inspired by Linux/Unix configuration (`/etc/nginx/nginx.conf`):
- Everything controlled by a single **plain-text file** (`app.conf`).
- A non-programmer can change 1 line, save, and the entire system adapts.
- The Framework Web UI can also edit this file visually (two-way sync).

### Primary Config File: `app.conf`

```ini
# ========================================================
# PLATFORM CONFIGURATION
# Change a line, save the file, everything adapts.
# ========================================================

[app]
name        = "Acme Operations Hub"
port        = 8080
env         = "development"       # development | staging | production
mode        = "fullstack"         # "api" (headless) | "fullstack" (API + Admin UI)

# --------------------------------------------------------
# DATABASE (Switch DBs by changing this single line)
# --------------------------------------------------------
[database]
url = "sqlite://./data/app.db"
# url = "postgres://admin:secret@db.company.internal:5432/acme_prod"
# url = "mysql://root:pass@127.0.0.1:3306/acme"

# --------------------------------------------------------
# ACTIVE MODULES
# --------------------------------------------------------
[modules]
enabled = ["crm", "billing", "inventory", "hr_leave"]

# --------------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------------
[auth]
provider            = "builtin"   # builtin | ldap | google | github | saml
allow_registration  = false
session_timeout     = "24h"
enable_2fa          = false

# --------------------------------------------------------
# FILE STORAGE
# --------------------------------------------------------
[storage]
driver     = "local"              # local | s3 | gcs
upload_dir = "./uploads"
max_size   = "25MB"
# s3_bucket = "my-company-files"
# s3_region = "us-east-1"

# --------------------------------------------------------
# CACHE
# --------------------------------------------------------
[cache]
driver = "memory"                 # memory | redis
# redis_url = "redis://localhost:6379"

# --------------------------------------------------------
# BACKGROUND JOBS
# --------------------------------------------------------
[jobs]
driver = "memory"                 # memory | redis
# redis_url = "redis://localhost:6379"

# --------------------------------------------------------
# MULTI-TENANCY
# --------------------------------------------------------
[tenancy]
enabled = false
mode    = "row_isolated"          # row_isolated | db_isolated

# --------------------------------------------------------
# LOCALIZATION
# --------------------------------------------------------
[i18n]
default_locale   = "en"
supported        = ["en", "hi", "ar", "fr"]
default_currency = "INR"
default_timezone = "Asia/Kolkata"
```

### Cascading Override Hierarchy

```
/etc/myplatform/app.conf       ← Company-wide defaults (lowest priority)
      │  overridden by
./app.conf                     ← Project-specific settings
      │  overridden by
./app.local.conf               ← Developer's private overrides (git-ignored)
      │  overridden by
ENV VARS (e.g. DATABASE_URL)   ← Docker / Kubernetes secrets (highest priority)
```

### Config Loader (Core Implementation)

```typescript
// core/src/config/loader.ts
import fs from 'fs';
import { parse as parseINI } from 'ini';

const DEFAULTS = {
  app:     { name: 'My App', port: 8080, env: 'development', mode: 'fullstack' },
  database:{ url: 'sqlite://./data/app.db' },
  modules: { enabled: ['*'] },
  auth:    { provider: 'builtin', session_timeout: '24h' },
  storage: { driver: 'local', upload_dir: './uploads' },
  cache:   { driver: 'memory' },
  jobs:    { driver: 'memory' },
  tenancy: { enabled: false },
  i18n:    { default_locale: 'en', default_currency: 'INR' },
};

export function loadConfig(): PlatformConfig {
  let config = { ...DEFAULTS };

  // Layer 1: System-wide
  if (fs.existsSync('/etc/myplatform/app.conf')) {
    config = deepMerge(config, parseINI(fs.readFileSync('/etc/myplatform/app.conf', 'utf-8')));
  }
  // Layer 2: Project
  if (fs.existsSync('./app.conf')) {
    config = deepMerge(config, parseINI(fs.readFileSync('./app.conf', 'utf-8')));
  }
  // Layer 3: Local overrides (git-ignored)
  if (fs.existsSync('./app.local.conf')) {
    config = deepMerge(config, parseINI(fs.readFileSync('./app.local.conf', 'utf-8')));
  }
  // Layer 4: Environment variables (highest priority)
  if (process.env.DATABASE_URL) config.database.url = process.env.DATABASE_URL;
  if (process.env.PORT) config.app.port = parseInt(process.env.PORT);

  return config;
}
```

---

## 5. Plug & Play Module System

### Module Structure

Every feature / business domain is a self-contained folder. You drop it into `/modules/`, and the framework auto-discovers and activates it:

```
my-platform/
├── core/                       ← Framework Engine (never edit)
├── app.conf                    ← Central configuration
└── modules/
    ├── crm/                    ← Module 1
    │   ├── manifest.json       ← Module metadata & permissions
    │   ├── entities/           ← Data schemas
    │   │   ├── customer.json
    │   │   └── lead.json
    │   ├── logic/              ← Business logic hooks
    │   │   └── customer.logic.ts
    │   ├── forms/              ← Form variants (optional)
    │   │   ├── quick_add.ts
    │   │   └── detailed.ts
    │   ├── jobs/               ← Background tasks (optional)
    │   │   └── weekly_report.job.ts
    │   └── custom_ui/          ← Custom UI widgets (optional)
    │       └── pipeline_board.tsx
    │
    ├── billing/                ← Module 2
    │   ├── manifest.json
    │   ├── entities/
    │   │   └── invoice.json
    │   └── logic/
    │       └── invoice.logic.ts
    │
    └── asset_tracker/          ← New module (just dropped in!)
        ├── manifest.json
        └── entities/
            └── asset.json
```

### Module Manifest (`manifest.json`)

```json
{
  "name": "crm",
  "label": "Customer Relationship Management",
  "version": "1.0.0",
  "description": "Manage customers, leads, and sales pipeline.",
  "icon": "users",
  "depends_on": [],
  "category": "Sales",
  "permissions": {
    "default_roles": ["SalesUser", "SalesManager"]
  }
}
```

### Auto-Discovery Engine

```typescript
// core/src/modules/discovery.ts
import fs from 'fs';
import path from 'path';

export async function discoverModules(modulesDir: string, enabledList: string[]) {
  const folders = fs.readdirSync(modulesDir);

  for (const folder of folders) {
    // Skip if not in enabled list (unless enabled = ["*"])
    if (!enabledList.includes('*') && !enabledList.includes(folder)) continue;

    const manifestPath = path.join(modulesDir, folder, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    // Auto-load entities
    const entitiesDir = path.join(modulesDir, folder, 'entities');
    if (fs.existsSync(entitiesDir)) {
      for (const file of fs.readdirSync(entitiesDir)) {
        const entitySpec = JSON.parse(fs.readFileSync(path.join(entitiesDir, file), 'utf-8'));
        await registerEntity(entitySpec);   // Creates DB table + API routes
      }
    }

    // Auto-load logic hooks
    const logicDir = path.join(modulesDir, folder, 'logic');
    if (fs.existsSync(logicDir)) {
      for (const file of fs.readdirSync(logicDir)) {
        const hooks = await import(path.join(logicDir, file));
        registerHooks(manifest.name, hooks.default);
      }
    }

    // Auto-load background jobs
    const jobsDir = path.join(modulesDir, folder, 'jobs');
    if (fs.existsSync(jobsDir)) {
      for (const file of fs.readdirSync(jobsDir)) {
        const job = await import(path.join(jobsDir, file));
        registerJob(manifest.name, job.default);
      }
    }

    console.log(`[MODULE] ✅ Loaded: ${manifest.label} (${manifest.name})`);
  }
}
```

---

## 6. Entity / Schema System

### Entity Definition (`entities/customer.json`)

A single JSON file defines the complete data structure. The framework derives everything from it:

```json
{
  "entity": "Customer",
  "label": "Customer",
  "module": "crm",
  "icon": "user",
  "table_name": "customers",

  "fields": [
    {
      "key": "name",
      "label": "Customer Name",
      "type": "string",
      "required": true,
      "searchable": true
    },
    {
      "key": "email",
      "label": "Email Address",
      "type": "email",
      "required": true,
      "unique": true
    },
    {
      "key": "phone",
      "label": "Phone",
      "type": "phone"
    },
    {
      "key": "category",
      "label": "Category",
      "type": "select",
      "options": ["Individual", "Business", "Government"],
      "default": "Individual"
    },
    {
      "key": "credit_limit",
      "label": "Credit Limit",
      "type": "currency",
      "default": 0
    },
    {
      "key": "assigned_to",
      "label": "Sales Rep",
      "type": "relation",
      "target": "User",
      "display_field": "full_name"
    },
    {
      "key": "addresses",
      "label": "Addresses",
      "type": "sub_collection",
      "target": "CustomerAddress"
    },
    {
      "key": "status",
      "label": "Status",
      "type": "badge",
      "options": ["Active", "Inactive", "Blocked"],
      "default": "Active"
    },
    {
      "key": "notes",
      "label": "Internal Notes",
      "type": "text",
      "show_if": "status == 'Blocked'"
    }
  ],

  "computed_fields": [
    {
      "key": "outstanding_balance",
      "label": "Outstanding Balance",
      "type": "currency",
      "compute": "SUM(invoices.amount WHERE invoices.status != 'Paid')"
    }
  ],

  "settings": {
    "title_field": "name",
    "sort_default": { "field": "created_at", "direction": "desc" },
    "allow_import": true,
    "allow_export": true,
    "track_changes": true
  },

  "permissions": {
    "read":   ["SalesUser", "SalesManager", "Admin"],
    "create": ["SalesUser", "SalesManager"],
    "update": ["SalesUser", "SalesManager"],
    "delete": ["Admin"]
  }
}
```

### Supported Field Types

| Type | Description | DB Column | UI Component |
| :--- | :--- | :--- | :--- |
| `string` | Short text (max 255 chars) | `VARCHAR(255)` | Text Input |
| `text` | Long text / paragraph | `TEXT` | Textarea |
| `richtext` | Formatted HTML content | `TEXT` | Rich Text Editor |
| `number` | Integer | `INTEGER` | Number Input |
| `decimal` | Floating point | `DECIMAL(18,6)` | Decimal Input |
| `currency` | Money value | `DECIMAL(18,2)` | Currency Input |
| `boolean` | True/False | `BOOLEAN` | Toggle Switch |
| `date` | Date only | `DATE` | Date Picker |
| `datetime` | Date + Time | `TIMESTAMP` | DateTime Picker |
| `time` | Time only | `TIME` | Time Picker |
| `email` | Email address | `VARCHAR(255)` | Email Input (validated) |
| `phone` | Phone number | `VARCHAR(50)` | Phone Input |
| `url` | Web URL | `VARCHAR(500)` | URL Input |
| `select` | Single choice from list | `VARCHAR(100)` | Dropdown |
| `multi_select` | Multiple choices | `JSON` | Multi-Select / Tags |
| `badge` | Status indicator | `VARCHAR(100)` | Colored Badge |
| `relation` | Foreign key to another entity | `UUID / INTEGER` | Autocomplete Lookup |
| `sub_collection` | Embedded child table | Separate Table | Inline Editable Table |
| `file` | File attachment | `VARCHAR(500)` (path) | File Upload |
| `image` | Image attachment | `VARCHAR(500)` (path) | Image Upload + Preview |
| `json` | Arbitrary JSON data | `JSONB` | JSON Editor |
| `color` | Color value | `VARCHAR(20)` | Color Picker |
| `geo` | Lat/Lng coordinates | `POINT` (PostGIS) | Map Picker |

---

## 7. Pluggable Database Layer

### Architecture

The framework core never talks directly to a specific database driver. It communicates through a universal `IDatabaseAdapter` interface:

```
┌──────────────────────────────────────┐
│           Framework Core             │
│  .find()  .create()  .syncSchema()   │
└──────────────────┬───────────────────┘
                   │
┌──────────────────▼───────────────────┐
│        IDatabaseAdapter              │
│     (Universal DB Contract)          │
└───┬──────────┬──────────┬──────────┬─┘
    │          │          │          │
┌───▼────┐┌───▼────┐┌───▼─────┐┌───▼──────┐
│Postgres││ MySQL  ││ SQLite  ││ MongoDB  │
│Adapter ││Adapter ││ Adapter ││ Adapter  │
└────────┘└────────┘└─────────┘└──────────┘
```

### Universal Database Contract

```typescript
// core/src/storage/adapter.interface.ts

export interface QueryOptions {
  where?: Record<string, any>;       // Field filters
  search?: string;                   // Full-text search
  limit?: number;                    // Pagination
  offset?: number;
  orderBy?: { field: string; direction: 'asc' | 'desc' };
  include?: string[];                // Eager-load relations
  select?: string[];                 // Specific columns
}

export interface IDatabaseAdapter {
  // Connection
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  healthCheck(): Promise<boolean>;

  // Schema Management (Auto-Migrations)
  syncSchema(entityName: string, fields: FieldSpec[]): Promise<void>;
  dropSchema(entityName: string): Promise<void>;

  // CRUD Operations
  findMany(entity: string, options?: QueryOptions): Promise<any[]>;
  findById(entity: string, id: string | number): Promise<any | null>;
  count(entity: string, options?: QueryOptions): Promise<number>;
  create(entity: string, data: Record<string, any>): Promise<any>;
  createMany(entity: string, data: Record<string, any>[]): Promise<any[]>;
  update(entity: string, id: string | number, data: Record<string, any>): Promise<any>;
  delete(entity: string, id: string | number): Promise<boolean>;

  // Transactions
  transaction<T>(fn: (trx: IDatabaseAdapter) => Promise<T>): Promise<T>;

  // Raw Query (escape hatch)
  raw(sql: string, params?: any[]): Promise<any>;
}
```

### Switching Databases

In `app.conf`, a one-line change:

```ini
# Local development (zero setup)
url = "sqlite://./data/app.db"

# Production PostgreSQL
# url = "postgres://admin:secret@db.company.internal:5432/acme_prod"

# Legacy MySQL server
# url = "mysql://root:pass@127.0.0.1:3306/acme"
```

The framework parses the URL scheme (`sqlite://`, `postgres://`, `mysql://`) and loads the correct adapter automatically.

---

## 8. Auto-Generated API Engine

### How It Works

For every entity registered in the system, the framework automatically generates a full REST API:

| HTTP Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/:entity` | List all records (with pagination, filtering, sorting, search) |
| `GET` | `/api/v1/:entity/:id` | Get a single record by ID |
| `POST` | `/api/v1/:entity` | Create a new record |
| `PATCH` | `/api/v1/:entity/:id` | Update a record |
| `DELETE` | `/api/v1/:entity/:id` | Delete a record |
| `POST` | `/api/v1/:entity/:id/action/:name` | Trigger a workflow action (e.g., Approve, Reject) |
| `GET` | `/api/v1/:entity/:id/history` | Get audit trail for a record |

### Query Parameters (Built-in)

```
GET /api/v1/customers?status=Active&sort=-created_at&limit=20&offset=0&search=acme
```

| Parameter | Example | Description |
| :--- | :--- | :--- |
| `?field=value` | `?status=Active` | Filter by field value |
| `?field__gt=value` | `?credit_limit__gt=1000` | Greater than |
| `?field__lt=value` | `?credit_limit__lt=5000` | Less than |
| `?field__in=a,b` | `?status__in=Active,Blocked` | In list |
| `?field__like=value` | `?name__like=acme` | Partial match |
| `?sort=field` | `?sort=-created_at` | Sort (prefix `-` for descending) |
| `?limit=N` | `?limit=20` | Page size |
| `?offset=N` | `?offset=40` | Skip N records |
| `?search=text` | `?search=john` | Full-text search across searchable fields |
| `?include=relation` | `?include=addresses` | Eager-load related data |

### API Response Format

```json
{
  "status": "success",
  "data": [
    {
      "id": "cust_001",
      "name": "Acme Corp",
      "email": "info@acme.com",
      "status": "Active",
      "created_at": "2026-10-15T12:00:00Z"
    }
  ],
  "meta": {
    "total": 245,
    "limit": 20,
    "offset": 0,
    "page": 1,
    "total_pages": 13
  }
}
```

### Runtime Modes

Controlled by `app.conf`:

| Mode | Setting | What Boots Up |
| :--- | :--- | :--- |
| **API Only (Headless)** | `mode = "api"` | Only JSON API endpoints + Swagger docs. No HTML/CSS/JS. Ultra-lightweight. |
| **Full-Stack** | `mode = "fullstack"` | JSON API + Built-in Admin Console (forms, grids, dashboards). |

---

## 9. Business Logic Architecture

### The 4-Layer Logic System

Real-world business logic varies from simple calculations to complex, project-specific rules. The framework provides 4 distinct layers:

```
┌──────────────────────────────────────────────────────────────┐
│ Layer 1: Declarative Rules (in JSON Schema)                  │ → No code needed
├──────────────────────────────────────────────────────────────┤
│ Layer 2: Lifecycle Hooks (entity.logic.ts)                   │ → Per-entity logic
├──────────────────────────────────────────────────────────────┤
│ Layer 3: Form Variants (forms/variant_name.ts)               │ → Per-form logic
├──────────────────────────────────────────────────────────────┤
│ Layer 4: Project Overrides (overrides/)                      │ → Per-project logic
└──────────────────────────────────────────────────────────────┘
```

### Layer 1: Declarative Rules (Zero Code)

For ~60% of common logic (defaults, computed values, conditional visibility):

```json
{
  "key": "total",
  "type": "currency",
  "compute": "quantity * unit_price * (1 + tax_rate)"
},
{
  "key": "approval_notes",
  "type": "text",
  "show_if": "total > 10000",
  "required_if": "total > 50000"
}
```

### Layer 2: Lifecycle Hooks

For backend business rules (validations, side effects, integrations):

```typescript
// modules/billing/logic/invoice.logic.ts

export default {
  beforeCreate: async ({ record, user, abort }) => {
    // Validate credit limit
    const customer = await app.entity('Customer').findById(record.customer_id);
    if (customer.outstanding_balance + record.total > customer.credit_limit) {
      abort('Credit limit exceeded for this customer.');
    }
  },

  beforeSave: async ({ record, prevRecord }) => {
    // Auto-calculate tax
    record.tax_amount = record.subtotal * record.tax_rate;
    record.total = record.subtotal + record.tax_amount;
  },

  afterCreate: async ({ record, notify }) => {
    // Send notification
    await notify.email({
      to: record.customer_email,
      template: 'invoice_created',
      data: record
    });
  },

  onStatusChange: async ({ record, from, to, notify }) => {
    if (to === 'Paid') {
      await app.entity('Payment').create({
        invoice_id: record.id,
        amount: record.total,
        paid_at: new Date()
      });
    }
  }
};
```

### Available Hook Events

| Hook | Trigger Point |
| :--- | :--- |
| `beforeCreate` | Before inserting a new record |
| `afterCreate` | After successful insert |
| `beforeSave` | Before any insert or update |
| `afterSave` | After any insert or update |
| `beforeUpdate` | Before updating an existing record |
| `afterUpdate` | After successful update |
| `beforeDelete` | Before deleting a record |
| `afterDelete` | After successful deletion |
| `onStatusChange` | When a workflow state field changes |
| `onFieldChange` | When a specific field value changes (UI-side) |

### Layer 3: Form Variants

Different forms for the same entity can have completely different behavior:

```typescript
// modules/orders/forms/quick_order.ts
export const QuickOrderForm = {
  label: "Quick Checkout",
  fields: ["customer_phone", "item_code", "quantity"],  // Only 3 fields shown

  onFieldChange: {
    item_code: async (value, { setFieldValue }) => {
      const item = await lookupBarcode(value);
      setFieldValue("unit_price", item.price);
      setFieldValue("item_name", item.name);
    }
  },

  onSubmit: async (data, { api }) => {
    return api.orders.quickCheckout(data);  // Custom submit logic
  }
};

// modules/orders/forms/b2b_contract.ts
export const B2BContractForm = {
  label: "Enterprise Contract Order",
  fields: ["*"],              // All fields shown
  required_extra: ["po_number", "contract_ref", "legal_terms"],  // Additional required fields

  onSubmit: async (data, { api, abort }) => {
    if (!data.legal_terms_accepted) {
      abort("Legal terms must be accepted for B2B contracts.");
    }
    return api.orders.createContract(data);
  }
};
```

### Layer 4: Project Overrides

When different projects (clients) need different business rules for the same module:

```
project-client-b/
├── app.conf
└── overrides/
    └── billing/
        └── tax_calculator.ts    ← Replaces default tax logic for this project only
```

```typescript
// overrides/billing/tax_calculator.ts
export function calculateTax(order) {
  // Custom EU VAT logic for Client B
  const vatRates = { FR: 0.20, DE: 0.19, NL: 0.21 };
  return order.amount * (vatRates[order.country] || 0.18);
}
```

The framework checks: *"Does this project have a local override? If yes, use it. Otherwise, use the default."*

---

## 10. Workflow & State Machine Engine

### Declarative Workflow Definition

Add a `workflow` block to any entity spec:

```json
{
  "entity": "LeaveRequest",
  "fields": [
    { "key": "employee", "type": "relation", "target": "Employee" },
    { "key": "leave_type", "type": "select", "options": ["Casual", "Sick", "Earned"] },
    { "key": "from_date", "type": "date", "required": true },
    { "key": "to_date", "type": "date", "required": true },
    { "key": "reason", "type": "text" },
    { "key": "status", "type": "badge" }
  ],

  "workflow": {
    "state_field": "status",
    "initial_state": "Draft",
    "transitions": [
      {
        "from": "Draft",
        "to": "Pending",
        "action": "Submit",
        "role": "Employee",
        "conditions": ["from_date > today()"]
      },
      {
        "from": "Pending",
        "to": "Approved",
        "action": "Approve",
        "role": "Manager"
      },
      {
        "from": "Pending",
        "to": "Rejected",
        "action": "Reject",
        "role": "Manager",
        "requires_comment": true
      },
      {
        "from": "Approved",
        "to": "Cancelled",
        "action": "Cancel",
        "role": ["Employee", "HR"],
        "conditions": ["from_date > today()"]
      }
    ]
  }
}
```

### UI Behavior

The admin console reads the workflow spec and:
- Shows only the **valid action buttons** based on the current state and the logged-in user's role.
- Grays out invalid transitions.
- Shows a **visual state timeline** at the top of the form.

```
  ● Draft  →  ● Pending  →  ◌ Approved
                              ◌ Rejected
```

---

## 11. Authentication & Security

### Supported Auth Providers (via `app.conf`)

```ini
[auth]
provider = "builtin"     # builtin | ldap | google | github | saml | custom
```

| Provider | Description |
| :--- | :--- |
| `builtin` | Email/password login with bcrypt hashing. Built-in signup, login, password reset. |
| `ldap` | Connects to corporate Active Directory / LDAP server. |
| `google` | OAuth2 "Sign in with Google". |
| `github` | OAuth2 "Sign in with GitHub". |
| `saml` | Enterprise SSO (SAML 2.0) for large organizations. |
| `custom` | Developer implements a custom auth adapter. |

### Session & Token Management

- **Development:** Cookie-based sessions (simple, works out of the box).
- **Production / API:** JWT tokens with refresh token rotation.
- **API Keys:** For server-to-server integrations (machine accounts).

### Security Features

| Feature | Description |
| :--- | :--- |
| Password Hashing | bcrypt with configurable salt rounds |
| Rate Limiting | Configurable per-endpoint request throttling |
| CORS | Configurable allowed origins |
| CSRF Protection | Built-in for cookie-based sessions |
| 2FA / MFA | Optional TOTP-based two-factor authentication |
| Brute-Force Protection | Account lockout after N failed login attempts |
| Input Sanitization | Built-in XSS and SQL injection prevention |

---

## 12. Role-Based Access Control (RBAC)

### Permission Levels

```
┌─────────────────────────────────────────────────────────────┐
│                    PERMISSION LEVELS                         │
├─────────────────────────────────────────────────────────────┤
│ Level 1: Module-Level     → Can this role access the CRM?  │
│ Level 2: Entity-Level     → Can this role read Customers?  │
│ Level 3: Action-Level     → Can this role delete Invoices? │
│ Level 4: Field-Level      → Can this role see Salary?      │
│ Level 5: Row-Level        → Can salespeople see only their │
│                              own leads?                     │
└─────────────────────────────────────────────────────────────┘
```

### Entity-Level Permissions (in schema)

```json
"permissions": {
  "read":   ["SalesUser", "SalesManager", "Admin"],
  "create": ["SalesUser", "SalesManager"],
  "update": ["SalesManager"],
  "delete": ["Admin"]
}
```

### Field-Level Permissions

```json
{
  "key": "salary",
  "label": "Salary",
  "type": "currency",
  "visible_to": ["HR", "Admin"],
  "editable_by": ["HR"]
}
```

### Row-Level Filtering

```json
"row_level_security": {
  "SalesUser": { "assigned_to": "$current_user" },
  "RegionalManager": { "region": "$current_user.region" }
}
```

A salesperson automatically sees only records where `assigned_to` matches their user ID. The framework injects these filters into every query transparently.

---

## 13. UI Layer (Auto-Generated Admin Console)

### Auto-Generated Screens (from Entity Spec)

For every entity, the framework generates:

| Screen | Description | Generated From |
| :--- | :--- | :--- |
| **List View** | Searchable, sortable data grid with filters. Column toggles, bulk actions, CSV export. | `fields` + `settings.sort_default` |
| **Create / Edit Form** | Dynamic form with correct input types, validations, conditional visibility, and relations. | `fields` + `show_if` / `required_if` |
| **Detail / Read View** | Read-only view with audit timeline. | `fields` + `track_changes` |
| **Sidebar Navigation** | Auto-generated menu items grouped by module. | `manifest.json` + `entity.icon` |

### Key UI Components

- **Dynamic Form Engine:** Reads entity JSON and renders the correct input for each field type.
- **Data Grid (TanStack Table):** Virtual scrolling, column resizing, pinning, inline editing.
- **Global Search (Cmd+K):** Searches across all entities and modules.
- **Notification Bell:** Real-time in-app notifications via WebSocket.
- **Dashboard Widgets:** Configurable cards, charts, KPIs per module.

---

## 14. Background Jobs & Cron

### Job Definition

Drop a `.job.ts` file into a module's `jobs/` folder:

```typescript
// modules/billing/jobs/monthly_invoice.job.ts
export default {
  name: "generate_monthly_invoices",
  cron: "0 0 1 * *",             // 1st of every month at midnight
  retries: 3,
  timeout: "10m",

  handle: async ({ app, logger }) => {
    const customers = await app.entity('Customer').findMany({ where: { status: 'Active' } });
    for (const customer of customers) {
      await app.entity('Invoice').create({
        customer_id: customer.id,
        period: getCurrentMonth(),
        status: 'Draft'
      });
    }
    logger.info(`Generated ${customers.length} invoices.`);
  }
};
```

### Manual Job Dispatch (from hooks or API)

```typescript
await app.jobs.dispatch('send_welcome_email', { userId: newUser.id });
```

### Configuration (`app.conf`)

```ini
[jobs]
driver = "memory"     # memory (dev) | redis (production)
# redis_url = "redis://localhost:6379"
concurrency = 5
```

---

## 15. Audit Trail & History

### Automatic Change Tracking

When `track_changes: true` is set on an entity, every insert, update, and delete is logged:

```json
{
  "id": "audit_001",
  "entity": "Customer",
  "record_id": "cust_042",
  "action": "update",
  "user": "john@company.com",
  "timestamp": "2026-10-15T14:30:00Z",
  "changes": [
    {
      "field": "credit_limit",
      "old_value": 5000,
      "new_value": 50000
    },
    {
      "field": "status",
      "old_value": "Active",
      "new_value": "Blocked"
    }
  ]
}
```

### Features

- **Timeline View:** In the UI, every record shows a timeline of who changed what and when.
- **Restore:** One-click "Restore to this version" button.
- **Diff View:** Side-by-side comparison of any two versions.

---

## 16. Notifications & Webhooks

### Notification Channels

```typescript
// Available inside any hook or job:
await notify.inApp({ to: userId, title: 'Invoice Approved', body: '...' });
await notify.email({ to: 'user@company.com', template: 'invoice_approved', data: record });
await notify.slack({ channel: '#billing', text: `Invoice ${record.id} approved.` });
await notify.webhook({ url: 'https://external.service/hook', payload: record });
```

### Webhook Configuration (Outgoing)

```json
{
  "entity": "Invoice",
  "events": ["afterCreate", "onStatusChange"],
  "url": "https://erp.company.com/api/webhooks/invoice",
  "secret": "webhook_secret_key",
  "retry_count": 3
}
```

---

## 17. Reporting & Dashboards

### Report Definition

```json
{
  "report": "Monthly Sales Summary",
  "entity": "Invoice",
  "type": "aggregate",
  "group_by": "month(created_at)",
  "metrics": [
    { "label": "Total Revenue", "compute": "SUM(total)" },
    { "label": "Invoice Count", "compute": "COUNT(*)" },
    { "label": "Avg Invoice Value", "compute": "AVG(total)" }
  ],
  "filters": [
    { "field": "status", "type": "select" },
    { "field": "created_at", "type": "date_range" }
  ],
  "chart": { "type": "bar", "x": "month", "y": "total_revenue" }
}
```

### Dashboard Widgets

Each module can define dashboard cards:

```json
{
  "dashboard": "billing_overview",
  "widgets": [
    { "type": "stat_card", "label": "Unpaid Invoices", "query": "COUNT(invoices WHERE status='Pending')" },
    { "type": "stat_card", "label": "Revenue This Month", "query": "SUM(invoices.total WHERE month=current)" },
    { "type": "chart", "report": "Monthly Sales Summary" },
    { "type": "recent_list", "entity": "Invoice", "limit": 5 }
  ]
}
```

---

## 18. Data Import / Export

### Built-in Capabilities

| Feature | Description |
| :--- | :--- |
| **CSV Import** | Upload a CSV → framework maps columns to entity fields → validates → bulk inserts. |
| **Excel Import** | Same as CSV but reads `.xlsx` files. |
| **Template Download** | "Download Import Template" button generates a pre-formatted CSV/Excel with correct column headers. |
| **CSV/Excel Export** | Export current filtered list view to CSV or Excel. |
| **JSON Export** | Full data export in JSON format for programmatic use. |

### Configuration (per entity)

```json
"settings": {
  "allow_import": true,
  "allow_export": true,
  "import_unique_key": "email"
}
```

---

## 19. Print & PDF Generation

### Print Templates

Each entity can have one or more print templates:

```
modules/billing/
└── templates/
    ├── invoice_standard.html    ← Default print layout
    └── invoice_thermal.html     ← POS receipt layout
```

### Template Syntax (HTML + Handlebars)

```html
<!-- templates/invoice_standard.html -->
<div class="invoice-header">
  <h1>{{company.name}}</h1>
  <p>Invoice #{{record.invoice_number}}</p>
  <p>Date: {{formatDate record.created_at "DD/MM/YYYY"}}</p>
</div>

<table>
  <tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
  {{#each record.items}}
  <tr>
    <td>{{this.item_name}}</td>
    <td>{{this.quantity}}</td>
    <td>{{formatCurrency this.unit_price}}</td>
    <td>{{formatCurrency this.line_total}}</td>
  </tr>
  {{/each}}
</table>

<div class="total">Grand Total: {{formatCurrency record.total}}</div>
```

### PDF Generation API

```
GET /api/v1/invoices/INV-001/print?template=invoice_standard&format=pdf
```

---

## 20. Multi-Tenancy

### Configuration

```ini
[tenancy]
enabled = true
mode = "row_isolated"    # row_isolated | db_isolated
```

| Mode | How It Works | Best For |
| :--- | :--- | :--- |
| **Row Isolated** | All tenants share one database. A `tenant_id` column is auto-added to every table. All queries auto-filter by tenant. | SaaS products with many small tenants. |
| **DB Isolated** | Each tenant gets their own separate database. | Enterprise clients needing strict data isolation. |

### Transparent to Developers

Developers never write `WHERE tenant_id = ?`. The framework injects it automatically.

---

## 21. Multi-Language (i18n) & Regional Formatting

### Translation Files

```
i18n/
├── en.json     ← English (default)
├── hi.json     ← Hindi
├── ar.json     ← Arabic
└── fr.json     ← French
```

```json
// i18n/hi.json
{
  "Customer": "ग्राहक",
  "Invoice": "चालान",
  "Save": "सेव करें",
  "Status": "स्थिति",
  "Approved": "स्वीकृत"
}
```

### Regional Formatting

| Setting | Example |
| :--- | :--- |
| Date Format | `DD/MM/YYYY` (India) vs `MM/DD/YYYY` (US) |
| Currency | `₹ 1,00,000.00` (India) vs `$100,000.00` (US) |
| Number Grouping | `1,00,000` (India) vs `100,000` (US) |
| Timezone | `Asia/Kolkata` vs `America/New_York` |

---

## 22. Caching Layer

### Configuration

```ini
[cache]
driver = "memory"     # memory (dev) | redis (production)
# redis_url = "redis://localhost:6379"
default_ttl = "5m"
```

### Usage in Hooks

```typescript
const cachedRate = await app.cache.get('exchange_rate_USD_INR');
if (!cachedRate) {
  const rate = await fetchExchangeRate('USD', 'INR');
  await app.cache.set('exchange_rate_USD_INR', rate, '1h');
}
```

---

## 23. Real-Time (WebSockets)

### Automatic Real-Time Updates

When a record is created, updated, or deleted, all connected clients subscribed to that entity receive a live update:

```typescript
// Frontend: Subscribe to live updates
app.subscribe('Invoice', (event) => {
  if (event.type === 'created') refreshList();
  if (event.type === 'updated') updateRow(event.record);
});
```

### Use Cases

- Live notification bell (new approvals, assignments).
- Real-time dashboard counters.
- Collaborative editing warnings ("User X is editing this record").

---

## 24. Universal Search

### How It Works

- The framework indexes all fields marked `searchable: true` across all modules.
- Users press `Cmd+K` (or `Ctrl+K`) to open a global search overlay.
- Results are grouped by entity type and ranked by relevance.

### Example

Pressing `Cmd+K` and typing `"acme"` returns:
- **Customers:** Acme Corp, Acme Industries
- **Invoices:** INV-2026-042 (for Acme Corp)
- **Assets:** Laptop-ACME-001

---

## 25. Developer CLI

### Commands

```bash
# Create a new project
myframe init my-project

# Create a new module
myframe create-module inventory

# Create a new entity inside a module
myframe create-entity inventory product

# Start the development server (auto-reloads on file changes)
myframe dev

# Run database migrations
myframe migrate

# Seed test data (50 realistic records per entity)
myframe seed

# Generate OpenAPI/Swagger documentation
myframe docs

# Build for production
myframe build

# Start production server
myframe start

# Export full project spec
myframe export-spec --format=json

# Backup database
myframe backup --output=./backups/

# Restore database
myframe restore ./backups/backup_2026-10-15.sql
```

---

## 26. Testing Framework

### Built-in Test Utilities

```typescript
// modules/billing/__tests__/invoice.test.ts
import { createTestApp } from '@your-org/testing';

describe('Invoice', () => {
  const app = createTestApp();   // Spins up in-memory SQLite

  beforeAll(async () => {
    await app.seed('Customer', 5);   // Seed 5 test customers
  });

  test('should not create invoice exceeding credit limit', async () => {
    const customer = await app.entity('Customer').findFirst();
    await customer.update({ credit_limit: 1000 });

    const result = await app.entity('Invoice').create({
      customer_id: customer.id,
      total: 5000
    });

    expect(result.error).toBe('Credit limit exceeded for this customer.');
  });

  test('should transition to Approved state', async () => {
    const invoice = await app.entity('Invoice').create({ total: 500, status: 'Draft' });
    await invoice.transitionTo('Approved', { user: managerUser });
    expect(invoice.status).toBe('Approved');
  });
});
```

---

## 27. Deployment & DevOps

### Docker Support

```dockerfile
# Dockerfile (auto-generated by CLI)
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
RUN npm run build
EXPOSE 8080
CMD ["npm", "start"]
```

### Docker Compose (Full Stack)

```yaml
# docker-compose.yml
version: '3.8'
services:
  app:
    build: .
    ports: ["8080:8080"]
    environment:
      - DATABASE_URL=postgres://admin:secret@db:5432/app
      - REDIS_URL=redis://cache:6379
    depends_on: [db, cache]

  db:
    image: postgres:16-alpine
    volumes: ["pgdata:/var/lib/postgresql/data"]
    environment:
      POSTGRES_DB: app
      POSTGRES_USER: admin
      POSTGRES_PASSWORD: secret

  cache:
    image: redis:7-alpine

volumes:
  pgdata:
```

### Environment Promotion

```
Development (SQLite, memory cache)
    ↓  myframe build
Staging (Postgres, Redis)
    ↓  myframe deploy --target=staging
Production (Postgres HA, Redis Cluster)
    ↓  myframe deploy --target=production
```

---

## 28. Backup & Restore

### Commands

```bash
# Full database backup
myframe backup --output=./backups/

# Backup with timestamp
myframe backup --output=./backups/backup_$(date +%Y%m%d).sql

# Restore from backup
myframe restore ./backups/backup_20261015.sql

# Scheduled daily backup (via cron in app.conf)
```

### Configuration

```ini
[backup]
auto_backup = true
schedule = "0 2 * * *"           # Daily at 2 AM
retention_days = 30
storage = "local"                # local | s3
# s3_bucket = "my-backups"
```

---

## 29. Module Marketplace / Registry

### Vision

A shared registry where teams can publish and install reusable modules:

```bash
# Search available modules
myframe marketplace search "hr"

# Install a community module
myframe install @company/hr-attendance

# Publish your module
myframe publish ./modules/asset-tracker
```

### Registry Types

| Type | Description |
| :--- | :--- |
| **Private Registry** | Internal company NPM-style registry for proprietary modules. |
| **Public Marketplace** | Open-source community modules (future phase). |

---

## 30. Roadmap & Phased Implementation

### Phase 1: Foundation (Weeks 1–4)

- [ ] Config loader (`app.conf` parser with cascading overrides)
- [ ] Entity schema parser (JSON → Zod validation)
- [ ] Pluggable DB adapter (SQLite + PostgreSQL)
- [ ] Auto-CRUD API engine (Fastify routes)
- [ ] Module auto-discovery
- [ ] Basic authentication (builtin provider)
- [ ] Developer CLI (`init`, `dev`, `create-module`, `create-entity`)

### Phase 2: Business Logic & UI (Weeks 5–8)

- [ ] Lifecycle hooks engine
- [ ] Form variants
- [ ] Workflow / state machine engine
- [ ] Auto-generated Admin Console (List View + Create/Edit Form)
- [ ] RBAC (entity-level + field-level permissions)
- [ ] Audit trail

### Phase 3: Enterprise Features (Weeks 9–12)

- [ ] Background job queue (BullMQ)
- [ ] Notification engine (email, in-app, webhook)
- [ ] Data import/export (CSV, Excel)
- [ ] Print / PDF templates
- [ ] Universal search (Cmd+K)
- [ ] Row-level security

### Phase 4: Scale & Polish (Weeks 13–16)

- [ ] Multi-tenancy
- [ ] Multi-language (i18n)
- [ ] Caching layer (Redis)
- [ ] Real-time WebSocket updates
- [ ] Reporting & dashboard engine
- [ ] Project overrides system
- [ ] Docker / CI-CD templates
- [ ] Backup & restore
- [ ] Testing framework & utilities
- [ ] API documentation (OpenAPI/Swagger auto-generation)
- [ ] Module marketplace / registry

---

> **Next Steps:**
> 1. Finalize the framework name and custom terminology.
> 2. Begin Phase 1 prototype development.
> 3. Pilot the framework on one real project to validate the architecture.
