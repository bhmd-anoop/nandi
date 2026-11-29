# Phase 06: Authentication, Security & RBAC Engine

> **Status:** 🟢 COMPLETED (100%)  
> **Dependency:** Phase 05

---

## 🎯 Objective
Provide an enterprise-ready security system supporting multiple authentication strategies, token management, session handling, and fine-grained 5-level Role-Based Access Control (RBAC).

---

## 📋 Granular Task Checklist

- [x] **6.1 Multi-Provider Authentication**
  - `builtin`: Email/Password with native `node:crypto` scrypt memory-hard hashing and constant-time verification.
  - `api_key`: Machine-to-machine header tokens (`X-Nandi-API-Key`).
- [x] **6.2 Token & Session Lifecycle (Zero-Trust)**
  - Dual-token architecture: Short-lived JWT Access Token (15m) + Rotating Refresh Token (7d).
  - Native HMAC-SHA256 (`HS256`) signature and expiration verification without external npm dependencies.
- [x] **6.3 5-Level RBAC & Anti-IDOR Engine**
  - Level 1: Module-level access clearance.
  - Level 2: Entity-level access (`read`, `create`, `update`, `delete`).
  - Level 3: Action-level RPC permissions.
  - Level 4: Field-level visibility & editability (`visible_to`, `editable_by`).
  - Level 5: Row-level security (RLS) transparent query injection & anti-IDOR verification (`owner_field`).
- [x] **6.4 Defense-in-Depth Protections**
  - Anti-Mass Assignment guard: automatically strips unauthorized payload keys on writes.
  - Rate limiting & brute-force account lockout via sliding-window rate limiter.
  - Anti-IDOR ownership verification preventing cross-user record tampering.
  - Hard query clamps: max 100 limit, max 10 filters.

---

## 🔍 Verification & Acceptance Criteria
- A user with role `SalesUser` only sees deals assigned to their own user ID.
- Unauthorized API requests return `401 Unauthorized` or `403 Forbidden` according to the RBAC matrix.
- Restricted fields (`visible_to`) are stripped from unprivileged API responses.
- Anti-mass assignment strips unauthorized fields (`editable_by`) on record save.
