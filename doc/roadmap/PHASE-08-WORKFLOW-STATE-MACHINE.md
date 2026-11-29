# Phase 08: Workflow & State Machine Engine

> **Status:** 🟢 COMPLETED (100%)  
> **Dependency:** Phase 06, Phase 07

---

## 🎯 Objective
Provide a robust state machine engine that models document lifecycles (Draft → Pending → Approved → Closed), enforces transition permission gates, and drives dynamic approval buttons in the UI.

---

## 📋 Granular Task Checklist

- [x] **8.1 Workflow Specification Parser**
  - Parse `workflow` block in `entity.json`
  - Attributes: `state_field`, `initial_state`, `states`, `transitions` (`from`, `to`, `action`, `roles`, `condition`, `requires_comment`)
- [x] **8.2 State Transition Validator**
  - Check whether the requested transition is valid from the current state
  - Verify that the calling user possesses one of the authorized roles (Level 3 RBAC)
  - Evaluate dynamic condition expressions via formula engine (e.g., `amount <= 50000`)
- [x] **8.3 Transition Execution Pipeline**
  - Update `state_field` atomically within database transaction
  - Require mandatory justification comments when `requires_comment: true`
  - Capture transition actor and audit timestamp
- [x] **8.4 Dynamic Action Discovery API**
  - Endpoint `GET /api/v1/:entity/:id/available-actions` returning permitted actions for the logged-in user and current document state.
  - Endpoint `POST /api/v1/:entity/:id/action/:actionName` executing workflow transitions.

---

## 🔍 Verification & Acceptance Criteria
- Non-manager user attempting to invoke the `Approve` action receives a 403 Forbidden response.
- Attempting to reject without a comment when `requires_comment: true` returns 422 Unprocessable Entity.
- Conditions dynamically filter available actions (Managers can only approve claims <= $50,000, Directors approve > $50,000).
- Successful transition advances document state to `Approved` and then `Paid`.
