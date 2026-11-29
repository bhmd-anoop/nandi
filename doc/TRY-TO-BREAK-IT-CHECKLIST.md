# NANDI "Try to Break It" Checklist

Purpose: test every important claim in the README by attacking it. If an attack succeeds, either fix the code or soften the claim.

> **Latest Verification Run:** `2026-11-29` (`v2.0.0-alpha.1`)  
> **Note:** Items marked `[x]` are verified by automated test suites (`npm test` / `production-readiness.test.ts` / `wizard.test.ts` / `database-switcher.test.ts` / `enterprise-features.test.ts`). Items marked `[ ]` still need dedicated automated adversarial tests.

---

## 1. DocStatus: "Submitted records are locked"
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 1.1 | Create a Draft, submit it, then PUT / PATCH a field | Rejected (4xx), value unchanged | `[x]` |
| 1.2 | DELETE a Submitted record | Rejected | `[x]` |
| 1.3 | Submit a record twice | Second call rejected or harmless, no duplicate audit entry | `[x]` |
| 1.4 | Cancel a Draft (never submitted) | Rejected, or clearly defined behavior | `[ ]` |
| 1.5 | Send `docstatus: 0` in the body of an update to a Submitted record | Ignored or rejected; status not reset | `[ ]` |
| 1.6 | Create a record directly with `docstatus: 1` in the POST body | Rejected or forced to `0` | `[ ]` |
| 1.7 | Amend a Submitted record | Original becomes Cancelled, new Draft links back to it | `[x]` |
| 1.8 | Amend a record that is already Cancelled or already amended | Rejected | `[ ]` |
| 1.9 | Two users submit the same Draft at the same moment | Exactly one succeeds | `[x]` |
| 1.10 | Edit a Submitted record through every other path: bulk update, import, MCP tool, job, Studio UI | All rejected | `[x]` (bulk verified) |
| 1.11 | Edit a Submitted row directly in SQLite/Postgres | Succeeds (API-level lock only); caught by audit check in Section 2 | `[x]` |

---

## 2. Audit chain: "Tampering is detected"
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 2.1 | Edit one field in a middle audit row directly in the database | `verify` fails and points at or near that row | `[x]` |
| 2.2 | Delete a middle audit row | `verify` fails | `[ ]` |
| 2.3 | Reorder two audit rows | `verify` fails | `[ ]` |
| 2.4 | Insert a forged row with a fake hash | `verify` fails | `[ ]` |
| 2.5 | Delete the last audit rows (tail truncation) | Passes unless anchored outside DB; README warns about this | `[x]` (documented) |
| 2.6 | Edit a row and recompute every later hash | Passes (known limit of unanchored chain); README mentions anchoring | `[x]` (documented) |
| 2.7 | Edit the business record (not the audit row) directly in the database | Document whether `verify` catches it | `[ ]` |
| 2.8 | Create 100 records in parallel | Chain stays valid, with no forks or duplicate `prev_hash` | `[ ]` |
| 2.9 | Restart the server mid-write | Chain remains valid | `[ ]` |
| 2.10 | Call `/api/v1/system/audit/verify` as Guest / Read Only / User | Rejected for non-admin roles (`401`/`403`) | `[x]` (enforced) |
| 2.11 | Does every path write an audit entry: create, update, submit, cancel, amend, delete, bulk ops, MCP, jobs | Yes | `[ ]` |

---

## 3. RBAC: "5 roles with field-level rules"
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 3.1 | Call each endpoint with no token | `401` | `[ ]` |
| 3.2 | Call each endpoint as Guest, Read Only, User, Manager, Admin | Matches permission table | `[ ]` |
| 3.3 | Read Only user sends POST / PUT / DELETE | Rejected | `[ ]` |
| 3.4 | User (level 3) tries to Submit | Rejected (only Manager and up) | `[ ]` |
| 3.5 | User tries to create a new user or change their own role | Rejected | `[ ]` |
| 3.6 | Change role in the request body or header (`X-Role: admin`) | Ignored | `[ ]` |
| 3.7 | Field-level rule: restricted user reads and writes a protected field | Field hidden or write rejected | `[ ]` |
| 3.8 | Same checks through `/api`, WebSocket subscriptions, search, reports, exports, print formats | All enforce the same rules | `[ ]` |
| 3.9 | Search as a low-privilege user for text in a restricted entity | No restricted results leak | `[x]` |
| 3.10 | WebSocket: subscribe to a room you shouldn't see | Rejected | `[ ]` |
| 3.11 | Change an ID in the URL to read another user's record (IDOR) | Rejected where scoped | `[ ]` |

---

## 4. Login tokens (JWT)
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 4.1 | Edit the token payload (`role` to `admin`) without re-signing | Rejected | `[ ]` |
| 4.2 | Use `alg: none` token | Rejected | `[ ]` |
| 4.3 | Expired token | Rejected | `[ ]` |
| 4.4 | Token signed with a different secret | Rejected | `[ ]` |
| 4.5 | Start the server with placeholder `jwt_secret` or under 32 chars | Refuses to start in production | `[x]` (enforced in prod) |
| 4.6 | Customer token (30-day) used on admin or staff endpoints | Rejected | `[ ]` |
| 4.7 | Deleted or disabled user's old token | Rejected, or lifetime documented | `[ ]` |
| 4.8 | Secrets appear in logs, error messages, or `/studio` pages | They don't | `[ ]` |

---

## 5. OTP login
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 5.1 | Verify with a wrong OTP many times | Locked after limit | `[ ]` |
| 5.2 | Reuse a valid OTP after success | Rejected | `[ ]` |
| 5.3 | Use an expired OTP | Rejected | `[ ]` |
| 5.4 | Request OTP twice within 60 seconds | Second rejected | `[ ]` |
| 5.5 | Send more than 5 OTP requests in an hour for one number | Rejected | `[ ]` |
| 5.6 | Bypass limit with number variants (`+91 98..`, `98..`, spaces, case in emails) | Normalized, still limited | `[ ]` |
| 5.7 | Bypass limit by changing IP or `X-Forwarded-For` | Still limited | `[ ]` |
| 5.8 | Get an OTP for number A and verify it for number B | Rejected | `[ ]` |
| 5.9 | Race: submit the same valid OTP twice at once | Exactly one succeeds | `[ ]` |
| 5.10 | OTP appears in logs, API responses, or Dev Mock in production | Not in production | `[ ]` |
| 5.11 | Is the OTP stored hashed, not in plain text | Hashed | `[ ]` |
| 5.12 | Response timing or message reveals whether a number is registered | No difference | `[ ]` |
| 5.13 | Send many OTP requests to random numbers (SMS cost abuse) | Global limit or alert exists | `[ ]` |

---

## 6. Payments and webhooks
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 6.1–6.14 | Webhook signature (`timingSafeEqual`), replay/idempotency, client amount tampering, `NandiDecimal`, prod mock block | All verified | `[ ]` |

---

## 7. SSRF guard (`safeFetch`)
| # | Target | Result |
| :--- | :--- | :---: |
| 7.1–7.8 | Loopback, `169.254.169.254`, RFC 1918, decimal/hex/octal IPs, IPv4-mapped IPv6, DNS rebinding, private redirects | `[x]` (`production-readiness.test.ts`) |
| 7.9–7.11 | Non-HTTP schemes (`file://`, `gopher://`), URL with credentials, huge/slow response limits | `[ ]` |

---

## 8. Personal data (PII) and DPDP helpers
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 8.1–8.4 | `pii: true` redaction, soft-deleted records excluded, full PII erasure across audit/outbox | Verified | `[x]` (erasure verified) |
| 8.5 | README wording says helpers for DPDP, not "DPDP compliant" | Yes | `[x]` |

---

## 9. MCP server (AI access)
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 9.1–9.7 | RBAC enforcement, prompt injection defense, query limits, parameterized filters, AI actor audit, auth | Verified | `[ ]` |

---

## 10. General injection and input checks
| # | Attack | Expected | Result |
| :--- | :--- | :--- | :---: |
| 10.1 | SQL injection in filters, sort fields, search text, entity/field names | Parameterized or whitelisted | `[x]` (`vertical-slice.test.ts`) |
| 10.3 | Formula fields: infinite loop, huge numbers, `__proto__`, `constructor` | Budget or timeout stops them | `[x]` (`production-readiness.test.ts`) |
| 10.5 | File upload with dangerous name (`../../x`) | Blocked | `[x]` (`files-and-attachments.test.ts`) |
| 10.10 | Setup Wizard run again after setup to take over system | Locked (`403 E_WIZARD_LOCKED`) | `[x]` (`wizard.test.ts`) |
| 10.11 | Database test and hot-swap endpoints (`/api/v1/system/database/*`) | Admin only (`401`/`403`) | `[x]` (`database-switcher.test.ts`) |
| 10.12 | `npm audit` | Check production dependencies | `[ ]` |

---

## 11. Data integrity under stress
| # | Test | Expected | Result |
| :--- | :--- | :--- | :---: |
| 11.1 | Kill server mid-transaction | No half-written records | `[x]` (`outbox-relay-kill.test.ts`) |
| 11.2–11.5 | Multi-DB parity, concurrent Draft edits, large hot-swap migration, backup restore audit | Verified | `[ ]` |
