import assert from 'node:assert';
import { compileEntity } from '../core/schema/compiler.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';

console.log('🧪 Testing NANDI "Great Errors" Diagnostic Engine...\n');

// -------------------------------------------------------------
// Test 1: Schema Typo in Field Type -> Pinpoints file, field & suggests fix
// -------------------------------------------------------------
console.log('▶ [1/3] Testing Schema Typo Diagnostic (e.g. "currensy")...');
const brokenSchema: any = {
  entity: 'Product',
  table_name: 'products',
  fields: [
    { key: 'name', label: 'Product Name', type: 'string' },
    { key: 'price', label: 'Price', type: 'currensy' } // Typo!
  ]
};

let capturedDiag: NandiDiagnosticError | null = null;
try {
  compileEntity(brokenSchema, 'modules/inventory/entities/product.json');
} catch (err: any) {
  if (err instanceof NandiDiagnosticError) {
    capturedDiag = err;
  }
}

assert.ok(capturedDiag !== null, 'Expected NandiDiagnosticError');
assert.strictEqual(capturedDiag.category, 'SCHEMA');
assert.strictEqual(capturedDiag.field, 'price');
assert.strictEqual(capturedDiag.filePath, 'modules/inventory/entities/product.json');
assert.strictEqual(capturedDiag.suggestion, 'Did you mean: "currency"?');

console.log('  --- Formatted Terminal Output Sample ---');
console.log(capturedDiag.formatTerminal());
console.log('  ✅ Schema diagnostic pinpoints file, field, why, and suggests closest valid type.\n');

// -------------------------------------------------------------
// Test 2: Query Filter Field Typo -> Suggests real field name
// -------------------------------------------------------------
console.log('▶ [2/3] Testing Query Typo Diagnostic (e.g. "emaiil")...');
const validSchema: any = {
  entity: 'User',
  table_name: 'users',
  fields: [
    { key: 'username', label: 'Username', type: 'string' },
    { key: 'email', label: 'Email', type: 'email' }
  ]
};
const compiled = compileEntity(validSchema);
const adapter = new SQLiteAdapter(':memory:');
adapter.syncTable(compiled);
const repo = new Repository(compiled, adapter);

capturedDiag = null;
try {
  repo.findMany({
    filters: [{ field: 'emaiil', operator: 'eq', value: 'test@example.com' }] // Typo!
  });
} catch (err: any) {
  if (err instanceof NandiDiagnosticError) {
    capturedDiag = err;
  }
}

assert.ok(capturedDiag !== null, 'Expected NandiDiagnosticError for query typo');
assert.strictEqual(capturedDiag.category, 'QUERY');
assert.strictEqual(capturedDiag.field, 'emaiil');
assert.strictEqual(capturedDiag.suggestion, 'Did you mean: "email"?');

console.log('  --- Formatted Terminal Output Sample ---');
console.log(capturedDiag.formatTerminal());
console.log('  ✅ Query diagnostic caught typo "emaiil" and suggested "email".\n');

// -------------------------------------------------------------
// Test 3: Business Rule Failure Diagnostic
// -------------------------------------------------------------
console.log('▶ [3/3] Testing Business Rule Failure Diagnostic...');
const businessRuleError = new NandiDiagnosticError({
  category: 'BUSINESS_RULE',
  message: 'Customer credit limit exceeded',
  entity: 'Invoice',
  field: 'total_amount',
  rule: 'ValidateCustomerCreditLimit',
  why: 'The total invoice amount ($75,000) exceeds the customer current credit balance ($50,000).',
  suggestion: 'Request CFO credit override approval or reduce the order quantity.'
});

assert.strictEqual(businessRuleError.category, 'BUSINESS_RULE');
assert.strictEqual(businessRuleError.rule, 'ValidateCustomerCreditLimit');
console.log('  --- Formatted Terminal Output Sample ---');
console.log(businessRuleError.formatTerminal());
console.log('  ✅ Business rule diagnostic provides entity, field, rule name, and clear action plan.\n');

console.log('🎉 ALL DIAGNOSTIC ENGINE TESTS PASSED!\n');
