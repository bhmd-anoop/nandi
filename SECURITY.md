# Security Policy

NANDI is designed for high-consequence environments (healthcare, clinical records, financial transactions, and compliance data). We take the security and integrity of our code seriously.

---

## Supported Versions

Only the latest release branch receives critical security updates.

| Version | Supported | Notes |
| :--- | :---: | :--- |
| `2.0.x-alpha` | ✅ Yes | Current development release |
| `< 2.0.0` | ❌ No | Deprecated development prototypes |

---

## Independent Audit Status

> [!IMPORTANT]
> **Maturity & Audit Notice**:
> NANDI is currently in **Alpha** (`v2.0.0-alpha.1`). While our automated mutation tests, concurrency suites, and in-tree AppSec guards (SSRF protection, AST sandbox, `crypto.scryptSync` password hashing, and SHA-256 hash-chained audit logging) pass internal test gates, **NANDI has not yet undergone an independent third-party security audit**.
>
> If you are deploying in a regulated environment, conduct your own internal security and penetration review before going to production.

---

## Built-In Security Primitives

* **Anti-SSRF Guard (`safeFetch`)**: Outbound requests are subject to connection-time DNS resolution and IP pinning. Requests to loopback addresses (`127.0.0.1`), RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local metadata addresses (`169.254.169.254`), and IPv6 equivalents are strictly blocked.
* **Tamper-Evident Hash-Chained Audit Log**: Mutation logs compute a cryptographic SHA-256 hash incorporating the previous entry's `prev_hash`. Direct out-of-band database row modification breaks the hash chain and triggers detection via `GET /api/v1/system/audit/verify`.
* **Formula AST Sandbox**: Virtual computed fields and workflow formulas are parsed and evaluated inside an isolated AST interpreter with a strict step-execution budget, preventing prototype pollution, unbounded loops, or process access.
* **DocStatus State Machine**: Server-side immutability locks prevent submitted documents (`DocStatus.Submitted`) from being modified via HTTP PUT/PATCH or repository update calls.

---

## Reporting a Vulnerability

If you discover a security vulnerability in NANDI, please do **NOT** open a public issue.

Please report the issue responsibly via email to:
* **Email**: `anoop.purohit@gmail.com` (or use GitHub Private Vulnerability Reporting)

### What to Include in Your Report
1. A clear description of the vulnerability and potential impact.
2. Step-by-step reproduction instructions or a minimal Proof of Concept (PoC).
3. The specific affected files, methods, or endpoints.
4. Any potential mitigations or patch proposals if available.

### Disclosure Timeline
* **Initial Acknowledgment**: Within 48 hours of receipt.
* **Triage & Assessment**: Within 5 business days.
* **Security Patch Release**: Fixes will be prepared on a private branch and released via a patch version bump.
* **Public Advisory**: A coordinated security advisory will be published once affected users have had reasonable time to upgrade.
