# Contributing to NANDI Framework

Thank you for your interest in contributing to NANDI! We welcome contributions from developers, systems architects, and domain experts (healthcare, banking, compliance).

NANDI is built for **audit-heavy, regulated environments**. As such, we hold code quality, mathematical precision, and test coverage to the highest standards.

---

## Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).

---

## Development Setup

### Prerequisites
* **Node.js**: `22.0.0` or higher (required for built-in `node:sqlite`)
* **TypeScript**: `5.8+`
* **Package Manager**: `npm`
* Optional: Docker (for testing PostgreSQL and MySQL adapters)

### Getting Started

1. **Fork and clone the repository:**
   ```bash
   git clone https://github.com/bhmd-anoop/nandi.git
   cd nandi
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Compile TypeScript:**
   ```bash
   npm run build
   ```

4. **Run the test suite:**
   ```bash
   npm test
   ```

---

## Architectural Principles & Invariants

When submitting PRs, ensure your code upholds these non-negotiable core invariants:

1. **Minimal Core Runtime Dependencies**:
   * The core framework (`SQLiteAdapter`, metamodel compiler, HTTP server, DocStatus, hash-chained audit log) relies only on `zod` and standard Node.js runtime primitives.
   * Do NOT add heavy third-party web frameworks or ORMs (Express, Koa, Fastify, Prisma, TypeORM, lodash, etc.) to runtime `dependencies`.
   * Optional database drivers (PostgreSQL `pg`, MySQL `mysql2`) are loaded dynamically when configured.

2. **DocStatus Immutability**:
   * Once a document transitions to `DocStatus.Submitted` (`1`), it is **immutable through the API and repository layer**. No repository `UPDATE` may alter submitted rows. Any modification must go through `.amend()` (creating an explicit cancellation + amendment draft).

3. **Audit Trail Integrity**:
   * All entity mutations must record a SHA-256 hash-chained entry (`prev_hash` + `hash`). Never bypass the audit logger during write pipelines.

4. **Fixed-Point Precision**:
   * Financial, medical, or unit-of-measure numeric calculations must use `NandiDecimal` (fixed-point arithmetic), never IEEE 754 floating-point JavaScript numbers.

5. **Memory-Safe Cursor Streaming**:
   * Table reads that may return unbounded datasets must support `.stream()` with bounded micro-batches (verified in `doc/BENCHMARK-1M-REPORT.md`).

---

## Running Tests

NANDI features isolated in-memory test sandboxes:

```bash
# Run core test suite
npm test

# Run thin vertical slice test
npx tsx tests/vertical-slice.test.ts

# Run enterprise features test suite (Prometheus, K8s, Cache, Hash-Chained Audit)
npx tsx tests/enterprise-features.test.ts

# Run database switcher test suite
npx tsx tests/database-switcher.test.ts

# Run quickstart setup wizard test suite
npx tsx tests/wizard.test.ts

# Run 1,000,000 records streaming benchmark
npx tsx tests/benchmark-1m.ts
```

All new features and bug fixes must include unit or integration tests verifying behavior and edge cases.

---

## Submitting Pull Requests

1. **Create a topic branch:**
   ```bash
   git checkout -b feat/your-feature-name
   # or
   git checkout -b fix/your-bug-fix
   ```

2. **Commit your changes:**
   * Write concise, conventional commit messages:
     * `feat(...)`: New feature or capability
     * `fix(...)`: Bug fix
     * `docs(...)`: Documentation changes
     * `test(...)`: Adding or refactoring tests
     * `refactor(...)`: Code refactor with no behavioral changes

3. **Push to your fork and submit a PR:**
   * Target the `main` branch.
   * Provide a clear description of what changed, why, and how you tested it.
   * Verify that GitHub Actions CI passes without warnings.

---

## Reporting Issues

* **Bugs**: Open an issue using the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.md) template. Provide reproduction steps, Node.js version, and OS.
* **Feature Requests**: Open an issue using the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.md) template. Clearly describe the use case and real-world compliance/audit justification.
* **Security Vulnerabilities**: Do **NOT** file public issues for security vulnerabilities. Follow the responsible disclosure guidelines in [SECURITY.md](SECURITY.md).
