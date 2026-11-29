import assert from 'node:assert';
import { compileEntity, extendEntity } from '../core/schema/compiler.js';
import { EntitySpec } from '../core/schema/types.js';
import { evaluateFormula, applyComputedFields } from '../core/schema/formula.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🐂 NANDI Framework — Running Phase 04 Entity Metamodel & Formula Tests...\n');

// -------------------------------------------------------------
// Test 1: Full 24 Field Types Zod Validation & Schema Compilation
// -------------------------------------------------------------
console.log('▶ [1/3] Testing Complete 24 Field Types Validation & Compilation...');

const fullEntitySpec: EntitySpec = {
  entity: 'ComprehensiveEntity',
  label: 'Comprehensive Test Entity',
  module: 'testing',
  table_name: 'test_comprehensive',
  fields: [
    { key: 'title', label: 'Title', type: 'string', required: true, min: 2, max: 100 },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'article_html', label: 'Article HTML', type: 'richtext' },
    { key: 'item_count', label: 'Item Count', type: 'number', min: 0 },
    { key: 'tax_rate', label: 'Tax Rate', type: 'decimal' },
    { key: 'price', label: 'Price', type: 'currency' },
    { key: 'is_active', label: 'Is Active', type: 'boolean', default: true },
    { key: 'launch_date', label: 'Launch Date', type: 'date' },
    { key: 'created_timestamp', label: 'Created Timestamp', type: 'datetime' },
    { key: 'shift_start', label: 'Shift Start', type: 'time' },
    { key: 'contact_email', label: 'Contact Email', type: 'email' },
    { key: 'phone_number', label: 'Phone Number', type: 'phone' },
    { key: 'website', label: 'Website', type: 'url' },
    { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Published', 'Archived'] },
    { key: 'tags', label: 'Tags', type: 'multi_select', options: ['Tech', 'News', 'Tutorial'] },
    { key: 'priority', label: 'Priority', type: 'badge' },
    { key: 'category_id', label: 'Category Relation', type: 'relation', target_entity: 'Category' },
    { key: 'line_items', label: 'Line Items', type: 'sub_collection', target_entity: 'LineItem' },
    { key: 'attachment', label: 'Attachment', type: 'file' },
    { key: 'hero_image', label: 'Hero Image', type: 'image' },
    { key: 'theme_color', label: 'Theme Color', type: 'color' },
    { key: 'location', label: 'Location Coordinates', type: 'geo' },
    { key: 'metadata', label: 'Metadata JSON', type: 'json' },
    { key: 'embedding', label: 'Vector Embedding', type: 'vector', dimensions: 1536 }
  ]
};

const compiled = compileEntity(fullEntitySpec);
assert.strictEqual(compiled.tableName, 'test_comprehensive');
assert.strictEqual(compiled.fieldKeys.size, 24 + 6); // 24 business fields + 6 system fields

// Test valid record parsing
const validRecord = {
  id: 'comp_001',
  title: 'Modern Architecture',
  description: 'In-depth guide',
  article_html: '<p>Content</p>',
  item_count: 42,
  tax_rate: 0.18,
  price: 99.99,
  is_active: true,
  launch_date: '2026-10-15',
  created_timestamp: new Date().toISOString(),
  shift_start: '09:30:00',
  contact_email: 'team@nandi.dev',
  phone_number: '+1-555-0199',
  website: 'https://nandi.dev',
  status: 'Published',
  tags: ['Tech', 'Tutorial'],
  priority: 'High',
  category_id: 'cat_999',
  line_items: [{ sku: 'A1', qty: 2 }],
  attachment: { id: 'file_1', url: 'https://s3.example.com/spec.pdf' },
  hero_image: { id: 'img_1', url: 'https://cdn.example.com/cover.png' },
  theme_color: '#3b82f6',
  location: { lat: 12.9716, lng: 77.5946, address: 'Bengaluru, India' },
  metadata: { version: '1.0', author: 'Team' },
  embedding: [0.012, -0.045, 0.891]
};

const parsed = compiled.validator.parse(validRecord);
assert.strictEqual(parsed.title, 'Modern Architecture');
assert.strictEqual(parsed.theme_color, '#3b82f6');
assert.strictEqual(parsed.shift_start, '09:30:00');
assert.strictEqual(parsed.contact_email, 'team@nandi.dev');
assert.strictEqual(parsed.website, 'https://nandi.dev');

// Test invalid types rejection (bad email, bad url, bad color, bad time)
let caughtValidationErrors = 0;

try {
  compiled.validator.parse({ ...validRecord, contact_email: 'not-an-email' });
} catch {
  caughtValidationErrors++;
}

try {
  compiled.validator.parse({ ...validRecord, website: 'not-a-url' });
} catch {
  caughtValidationErrors++;
}

try {
  compiled.validator.parse({ ...validRecord, theme_color: 'blue-not-hex' });
} catch {
  caughtValidationErrors++;
}

try {
  compiled.validator.parse({ ...validRecord, shift_start: '25:99:99' }); // Invalid time
} catch {
  caughtValidationErrors++;
}

assert.strictEqual(caughtValidationErrors, 4, 'Must reject invalid email, url, color, and time');
console.log('  ✅ All 24 field types compiled and validated with strict type safety.\n');

// -------------------------------------------------------------
// Test 2: Safe Formula & Computed Fields Engine
// -------------------------------------------------------------
console.log('▶ [2/3] Testing Computed & Formula Fields Engine...');

// Pure formula evaluation
assert.strictEqual(evaluateFormula('quantity * unit_price', { quantity: 5, unit_price: 20 }), 100);
assert.strictEqual(evaluateFormula('round(subtotal * (1 - discount / 100), 2)', { subtotal: 99.95, discount: 15 }), 84.96);
assert.strictEqual(evaluateFormula('first_name + " " + last_name', { first_name: 'Lord', last_name: 'Shiva' }), 'Lord Shiva');
assert.strictEqual(evaluateFormula('score >= 90 ? "A+" : score >= 80 ? "A" : "B"', { score: 92 }), 'A+');
assert.strictEqual(evaluateFormula('score >= 90 ? "A+" : score >= 80 ? "A" : "B"', { score: 85 }), 'A');
assert.strictEqual(evaluateFormula('score >= 90 ? "A+" : score >= 80 ? "A" : "B"', { score: 75 }), 'B');
assert.strictEqual(evaluateFormula('max(a, b, c)', { a: 10, b: 55, c: 23 }), 55);
assert.strictEqual(evaluateFormula('coalesce(nickname, full_name, "Guest")', { nickname: null, full_name: 'Dev' }), 'Dev');

// Computed fields integrated into Repository
const invoiceSpec: EntitySpec = {
  entity: 'Invoice',
  label: 'Sales Invoice',
  module: 'billing',
  table_name: 'invoices',
  fields: [
    { key: 'customer_name', label: 'Customer', type: 'string', required: true },
    { key: 'quantity', label: 'Quantity', type: 'number', required: true },
    { key: 'unit_price', label: 'Unit Price', type: 'currency', required: true },
    { key: 'discount_pct', label: 'Discount %', type: 'decimal', default: 0 },
    { key: 'subtotal', label: 'Subtotal', type: 'currency', compute: 'quantity * unit_price' },
    { key: 'total_amount', label: 'Total Amount', type: 'currency', compute: 'round(quantity * unit_price * (1 - discount_pct / 100), 2)' },
    { key: 'tier', label: 'Customer Tier', type: 'string', compute: 'total_amount >= 500 ? "VIP" : "Standard"' }
  ]
};

const invoiceCompiled = compileEntity(invoiceSpec);
const adapter = new SQLiteAdapter(':memory:');
adapter.syncTable(invoiceCompiled);
const invoiceRepo = new Repository(invoiceCompiled, adapter);

await invoiceRepo.save({
  id: 'inv_101',
  customer_name: 'Acme Corporation',
  quantity: 10,
  unit_price: 60,
  discount_pct: 10
});

const savedInvoice = invoiceRepo.findById('inv_101');
assert.ok(savedInvoice);
assert.strictEqual(savedInvoice.subtotal, 600, 'Subtotal must be automatically computed (10 * 60 = 600)');
assert.strictEqual(savedInvoice.total_amount, 540, 'Total must be computed with discount (600 - 10% = 540)');
assert.strictEqual(savedInvoice.tier, 'VIP', 'Tier must be VIP since total_amount >= 500');

// Update quantity and verify computed fields are re-evaluated
invoiceRepo.update('inv_101', { quantity: 2, discount_pct: 0 });
const updatedInvoice = invoiceRepo.findById('inv_101');
assert.strictEqual(updatedInvoice.subtotal, 120, 'Subtotal recomputed after update');
assert.strictEqual(updatedInvoice.total_amount, 120, 'Total recomputed after update');
assert.strictEqual(updatedInvoice.tier, 'Standard', 'Tier recomputed to Standard');

console.log('  ✅ Computed fields automatically calculated and re-evaluated on save and update.\n');

// -------------------------------------------------------------
// Test 3: Dynamic Field Extensions (Custom Fields)
// -------------------------------------------------------------
console.log('▶ [3/3] Testing Dynamic Field Extensions (Custom Fields)...');

const basePatientSpec: EntitySpec = {
  entity: 'Patient',
  label: 'Clinic Patient',
  module: 'healthcare',
  table_name: 'patients',
  fields: [
    { key: 'full_name', label: 'Full Name', type: 'string', required: true },
    { key: 'birth_date', label: 'Birth Date', type: 'date', required: true }
  ]
};

const extendedPatientSpec = extendEntity(basePatientSpec, {
  fields: [
    { key: 'blood_group', label: 'Blood Group', type: 'badge', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
    { key: 'emergency_phone', label: 'Emergency Phone', type: 'phone', required: false }
  ]
});

assert.strictEqual(extendedPatientSpec.fields.length, 4);
const bloodGroupField = extendedPatientSpec.fields.find((f) => f.key === 'blood_group');
assert.ok(bloodGroupField);
assert.strictEqual(bloodGroupField.custom, true, 'Extension fields must be tagged with custom: true');

// Ensure collision with existing field key throws diagnostic error
let caughtCollision = false;
try {
  extendEntity(basePatientSpec, {
    fields: [{ key: 'full_name', label: 'Duplicate Name', type: 'string' }]
  });
} catch (err: any) {
  assert.ok(err instanceof NandiDiagnosticError);
  assert.strictEqual(err.code, 'E_SCHEMA_DUPLICATE_FIELD_KEY');
  assert.ok(err.suggestion.includes('Rename the custom field'));
  caughtCollision = true;
}

assert.ok(caughtCollision, 'Must reject duplicate field keys during dynamic extension');

// Verify extended entity compiles into live repository
const patientCompiled = compileEntity(extendedPatientSpec);
adapter.syncTable(patientCompiled);
const patientRepo = new Repository(patientCompiled, adapter);

await patientRepo.save({
  id: 'pat_001',
  full_name: 'Aryabhata',
  birth_date: '1985-05-20',
  blood_group: 'O+',
  emergency_phone: '+91-9876543210'
});

const savedPatient = patientRepo.findById('pat_001');
assert.strictEqual(savedPatient.full_name, 'Aryabhata');
assert.strictEqual(savedPatient.blood_group, 'O+');
assert.strictEqual(savedPatient.emergency_phone, '+91-9876543210');

console.log('  ✅ Dynamic field extensions merged, validated, and persisted successfully.\n');

console.log('🎉 ALL PHASE 04 ENTITY METAMODEL TESTS PASSED!\n');
