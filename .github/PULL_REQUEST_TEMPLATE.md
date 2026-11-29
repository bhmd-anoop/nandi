## Description
Please include a summary of the change, motivation, and context.

Fixes #(issue number)

## Type of Change
- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Documentation update
- [ ] Performance improvement / Refactoring

## Architectural Invariants Checklist
- [ ] **Zero Core Runtime Dependencies**: No heavy third-party runtime frameworks added to core `dependencies`.
- [ ] **DocStatus Immutability**: Submitted records (`DocStatus.Submitted`) remain strictly immutable.
- [ ] **Audit Trail Integrity**: All data mutations produce a valid Merkle-chained audit log entry.
- [ ] **Fixed-Point Arithmetic**: Numerical financial and clinical calculations utilize `NandiDecimal`.
- [ ] **Test Coverage**: Added corresponding unit/integration tests in `tests/`.
- [ ] **CI Pass**: All test suites pass locally via `npm test`.
