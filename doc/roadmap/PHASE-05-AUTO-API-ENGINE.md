# Phase 05: Auto-CRUD REST & RPC API Engine

> **Status:** 🟢 COMPLETED (100%)  
> **Dependency:** Phase 03, Phase 04

---

## 🎯 Objective
Automatically generate standardized, high-performance REST and RPC endpoints for every registered entity with full support for filtering, pagination, sorting, search, and OpenAPI documentation.

---

## 📋 Granular Task Checklist

- [x] **5.1 Universal Controller Engine**
  - Auto-mount endpoints per entity:
    - `GET    /api/v1/:entity` (List with query parameters)
    - `GET    /api/v1/:entity/:id` (Find by ID)
    - `POST   /api/v1/:entity` (Create with Zod validation)
    - `PUT/PATCH /api/v1/:entity/:id` (Update with optimistic locking CAS)
    - `DELETE /api/v1/:entity/:id` (Soft-delete or `?force=true` purge)
    - `POST   /api/v1/:entity/:id/restore` (Recycle Bin restore)
- [x] **5.2 Advanced Query Language (URL Parser)**
  - Operator filters: `?price__gt=100`, `?status=Active`, `?category__in=A,B,C`, `?name__like=Acme`
  - Sorting: `?sort=-created_at,name` (- prefix for desc)
  - Pagination: `?limit=25&offset=50`
  - Search: `?search=keyword` across all fields marked `searchable: true`
- [x] **5.3 Standardized Envelope Response**
  - Success format: `{ status: "success", data: [...], meta: { limit, offset, count } }`
  - Single item format: `{ status: "success", data: { ... } }`
  - Standard error envelope: `{ status: "error", code: "E_VALIDATION_ERROR", message: "...", details: [...] }`
- [x] **5.4 Automated OpenAPI / Swagger 3.0 Generation**
  - Dynamic generation of `/api/v1/openapi.json` directly from registered entity schemas and field types.
- [x] **5.5 Headless Mode Switch**
  - When `mode = "api"`, completely skip static UI bundle loading for ultra-low memory footprint (<35MB).

---

## 🔍 Verification & Acceptance Criteria
- Sending `GET /api/v1/customers?credit_limit__gt=5000` returns paginated JSON data matching the query.
- Invalid POST payload returns `400 Bad Request` with exact field-level validation errors.
- Concurrency conflicts return `409 Conflict` on `_lock_version` mismatches.
- Soft-deleted records are excluded by default, retrievable via `?include_deleted=true`, and restorable via `/restore`.
