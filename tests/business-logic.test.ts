import assert from 'node:assert';
import { compileEntity } from '../core/schema/compiler.js';
import { EntitySpec } from '../core/schema/types.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import { HookPipeline } from '../core/logic/hooks.js';
import { DeclarativeLogicEngine } from '../core/logic/declarative.js';
import { FormVariantEngine } from '../core/logic/variants.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🐂 NANDI Framework — Running Phase 07 4-Layer Business Logic Tests...\n');

// -------------------------------------------------------------
// Test 1: Layer 1 - Declarative Schema Logic (required_if, show_if)
// -------------------------------------------------------------
console.log('▶ [1/4] Testing Layer 1: Declarative Schema Logic (required_if & show_if)...');

const loanSpec: EntitySpec = {
  entity: 'LoanApplication',
  label: 'Loan Application',
  module: 'banking',
  table_name: 'loan_applications',
  fields: [
    { key: 'applicant_name', label: 'Applicant Name', type: 'string', required: true },
    { key: 'loan_amount', label: 'Loan Amount', type: 'currency', required: true },
    { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Approved', 'Rejected'], default: 'Draft' },
    {
      key: 'rejection_reason',
      label: 'Rejection Reason',
      type: 'text',
      required_if: "status == 'Rejected'"
    } as any,
    {
      key: 'guarantor_name',
      label: 'Guarantor Name',
      type: 'string',
      show_if: 'loan_amount >= 500000'
    }
  ]
};

const loanCompiled = compileEntity(loanSpec);
const adapter = new SQLiteAdapter(':memory:');
adapter.syncTable(loanCompiled);
const loanRepo = new Repository(loanCompiled, adapter);

// 1. Saving in Draft without rejection_reason -> SUCCEEDS
await loanRepo.save({
  id: 'loan_001',
  applicant_name: 'Dev Sharma',
  loan_amount: 100000,
  status: 'Draft'
});
const savedDraft = loanRepo.findById('loan_001');
assert.ok(savedDraft);
assert.strictEqual(savedDraft.applicant_name, 'Dev Sharma');

// 2. Saving in Rejected without rejection_reason -> THROWS E_VALIDATION_CONDITIONAL_REQUIRED
let caughtConditional = false;
try {
  await loanRepo.save({
    id: 'loan_002',
    applicant_name: 'Anita Verma',
    loan_amount: 200000,
    status: 'Rejected'
    // rejection_reason is missing!
  });
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_VALIDATION_CONDITIONAL_REQUIRED');
  assert.strictEqual(err.field, 'rejection_reason');
  caughtConditional = true;
}
assert.ok(caughtConditional, 'Must throw when required_if condition is satisfied but field is empty');

// 3. Testing show_if
const guarantorField = loanSpec.fields.find((f) => f.key === 'guarantor_name')!;
assert.strictEqual(DeclarativeLogicEngine.isFieldVisible(guarantorField, { loan_amount: 200000 }), false);
assert.strictEqual(DeclarativeLogicEngine.isFieldVisible(guarantorField, { loan_amount: 750000 }), true);
console.log('  ✅ Declarative required_if enforced and show_if dynamically evaluated.\n');

// -------------------------------------------------------------
// Test 2: Layer 2 - Lifecycle Hooks Pipeline & Abort
// -------------------------------------------------------------
console.log('▶ [2/4] Testing Layer 2: Lifecycle Hooks Pipeline & Transaction Abort...');

const poSpec: EntitySpec = {
  entity: 'PurchaseOrder',
  label: 'Purchase Order',
  module: 'procurement',
  table_name: 'purchase_orders',
  fields: [
    { key: 'po_number', label: 'PO Number', type: 'string', required: true },
    { key: 'total_amount', label: 'Total Amount', type: 'currency', required: true },
    { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Issued', 'Fulfilled'], default: 'Draft' },
    { key: 'audit_log', label: 'Audit Log', type: 'string' }
  ]
};

const poCompiled = compileEntity(poSpec);
adapter.syncTable(poCompiled);
const poRepo = new Repository(poCompiled, adapter);

let statusChangeTriggered = false;

// Register Lifecycle Hooks on PurchaseOrder
HookPipeline.register('PurchaseOrder', {
  beforeCreate: (ctx) => {
    // Abort high value PO without authorization
    if (ctx.record.total_amount > 100000) {
      ctx.abort('Purchase orders above 100,000 require Board authorization', 'E_BOARD_AUTH_REQUIRED', 'total_amount');
    }
  },
  onStatusChange: (ctx, oldStatus, newStatus) => {
    statusChangeTriggered = true;
    ctx.record.audit_log = `Status shifted from ${oldStatus} to ${newStatus}`;
  },
  beforeDelete: (ctx) => {
    if (ctx.record.status === 'Fulfilled') {
      ctx.abort('Cannot delete a fulfilled purchase order', 'E_PO_FULFILLED_LOCKED');
    }
  }
});

// 1. High value creation -> ABORTS
let caughtAbort = false;
try {
  await poRepo.save({
    id: 'po_999',
    po_number: 'PO-999',
    total_amount: 250000
  });
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_BOARD_AUTH_REQUIRED');
  caughtAbort = true;
}
assert.ok(caughtAbort, 'Must abort operation when lifecycle hook calls ctx.abort()');

// 2. Normal value creation -> SUCCEEDS
await poRepo.save({
  id: 'po_001',
  po_number: 'PO-001',
  total_amount: 45000,
  status: 'Draft'
});
const savedPo = poRepo.findById('po_001');
assert.ok(savedPo);

// 3. Status change hook test
poRepo.update('po_001', { status: 'Fulfilled' });
assert.ok(statusChangeTriggered, 'onStatusChange hook must execute when status changes');
const updatedPo = poRepo.findById('po_001');
assert.strictEqual(updatedPo.status, 'Fulfilled');
assert.strictEqual(updatedPo.audit_log, 'Status shifted from Draft to Fulfilled');

// 4. Delete fulfilled PO -> ABORTS
let caughtDeleteAbort = false;
try {
  poRepo.delete('po_001');
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_PO_FULFILLED_LOCKED');
  caughtDeleteAbort = true;
}
assert.ok(caughtDeleteAbort, 'beforeDelete hook must prevent deletion of locked record');
console.log('  ✅ Lifecycle hooks (beforeCreate, onStatusChange, beforeDelete) executed cleanly.\n');

// -------------------------------------------------------------
// Test 3: Layer 3 - Form Variants & Context Engine
// -------------------------------------------------------------
console.log('▶ [3/4] Testing Layer 3: Form Variants & Context Engine...');

const employeeSpec: EntitySpec = {
  entity: 'Employee',
  label: 'Company Employee',
  module: 'hr',
  table_name: 'employees',
  fields: [
    { key: 'first_name', label: 'First Name', type: 'string', required: true },
    { key: 'last_name', label: 'Last Name', type: 'string', required: true },
    { key: 'work_email', label: 'Work Email', type: 'email', required: true },
    { key: 'salary', label: 'Salary', type: 'currency', required: true },
    { key: 'national_id', label: 'National ID', type: 'string', required: true },
    { key: 'emergency_contact', label: 'Emergency Contact', type: 'string' }
  ]
};

const baseEmpCompiled = compileEntity(employeeSpec);

// Register a "quick_add" form presentation variant (only 3 fields)
FormVariantEngine.registerVariant('Employee', {
  name: 'quick_add',
  label: 'Quick Add Employee',
  fields: ['first_name', 'work_email'],
  fieldOverrides: {
    first_name: { label: 'Candidate Name' }
  }
});

const quickAddVariant = FormVariantEngine.getVariant(baseEmpCompiled, 'quick_add');
assert.strictEqual(quickAddVariant.spec.fields.length, 2);
assert.strictEqual(quickAddVariant.spec.fields[0].label, 'Candidate Name');

// Validating against the variant only requires the variant fields
const quickPayload = { id: 'emp_01', first_name: 'Raj', work_email: 'raj@corp.com' };
const parsedQuick = quickAddVariant.validator.parse(quickPayload);
assert.strictEqual(parsedQuick.first_name, 'Raj');

// Querying unknown variant throws diagnostic error
let caughtUnknownVariant = false;
try {
  FormVariantEngine.getVariant(baseEmpCompiled, 'unknown_variant_99');
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_VARIANT_NOT_FOUND');
  caughtUnknownVariant = true;
}
assert.ok(caughtUnknownVariant, 'Must reject unregistered form variants with diagnostic suggestion');
console.log('  ✅ Form variants generated custom field projections and validators.\n');

// -------------------------------------------------------------
// Test 4: Layer 4 - Project-Level Extensibility Overrides
// -------------------------------------------------------------
console.log('▶ [4/4] Testing Layer 4: Project-Level Hook Overrides...');

// Project B registers an override hook on LoanApplication to mandate maximum loan amounts
HookPipeline.register('LoanApplication', {
  beforeCreate: (ctx) => {
    if (ctx.record.loan_amount > 2000000) {
      ctx.abort('Project Policy Override: Loan amounts capped at 2,000,000 in this jurisdiction', 'E_PROJECT_LOAN_CAP');
    }
  }
});

let caughtOverride = false;
try {
  await loanRepo.save({
    id: 'loan_override',
    applicant_name: 'Suresh Patel',
    loan_amount: 3500000,
    status: 'Draft'
  });
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_PROJECT_LOAN_CAP');
  caughtOverride = true;
}
assert.ok(caughtOverride, 'Project-level hook override must execute and enforce custom constraint');
console.log('  ✅ Project-level business rule override executed cleanly without modifying base schema.\n');

console.log('🎉 ALL PHASE 07 4-LAYER BUSINESS LOGIC TESTS PASSED!\n');
