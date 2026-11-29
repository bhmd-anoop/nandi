import assert from 'node:assert';
import { compileEntityWithVersions } from '../core/schema/compiler.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';

console.log('🧪 Testing NANDI "Instant Version Shifting" (v1.0.0 ⇋ v2.0.0)...\n');

// An entity that evolved over time: v1.0.0 (Legacy) vs v2.0.0 (Active)
const multiVersionInvoiceSpec: any = {
  entity: 'Invoice',
  label: 'Invoice',
  module: 'billing',
  table_name: 'invoices',
  version: '2.0.0', // Current active version
  fields: [
    { key: 'invoice_number', label: 'Invoice #', type: 'string', required: true },
    { key: 'amount', label: 'Amount', type: 'currency', required: true },
    { key: 'gstin', label: 'GST Tax ID', type: 'string', default: 'NOT_APPLICABLE' }, // Added in v2!
    { key: 'tax_rate', label: 'Tax Rate', type: 'decimal', default: 0.18 }
  ],
  versions: {
    '1.0.0': {
      // Historical v1.0.0: Did NOT have GSTIN or tax_rate
      fields: [
        { key: 'invoice_number', label: 'Invoice #', type: 'string', required: true },
        { key: 'amount', label: 'Amount', type: 'currency', required: true }
      ]
    }
  }
};

// 1. Compile both versions at boot
const versionMap = compileEntityWithVersions(multiVersionInvoiceSpec);
assert.strictEqual(versionMap.size, 2, 'Should compile both v1.0.0 and v2.0.0');
assert.ok(versionMap.has('1.0.0'), 'Missing v1.0.0 in compiled map');
assert.ok(versionMap.has('2.0.0'), 'Missing v2.0.0 in compiled map');

const adapter = new SQLiteAdapter(':memory:');
// Database table has all columns to store all historical data
adapter.syncTable(versionMap.get('2.0.0')!);

const repoV2 = new Repository(versionMap.get('2.0.0')!, adapter, versionMap);

// 2. Insert record under v2.0.0 (requires gstin)
console.log('▶ [1/4] Operating under v2.0.0 (Default active version)...');
const v2Data = {
  id: 'INV-2026-001',
  invoice_number: 'INV-2026-001',
  amount: 50000,
  gstin: '29ABCDE1234F1Z5',
  tax_rate: 0.18
};
const v2Parsed = repoV2.getCompiledEntity().validator.safeParse(v2Data);
assert.ok(v2Parsed.success, 'v2 record should be valid under v2 validator');
await repoV2.save(v2Data);
console.log('  ✅ Saved record under v2.0.0 (with GSTIN & tax_rate).\n');

// 3. Developer shifts to v1.0.0 at runtime with repo.version('1.0.0')!
console.log('▶ [2/4] Shifting repository to v1.0.0 (Historical version)...');
const repoV1 = repoV2.version('1.0.0');
assert.strictEqual(repoV1.getCompiledEntity().spec.version, '1.0.0');

// Under v1.0.0, GSTIN was not in schema. A legacy record without GSTIN is 100% valid:
const v1LegacyData = {
  id: 'INV-2024-999',
  invoice_number: 'INV-2024-999',
  amount: 25000
};
const v1Parsed = repoV1.getCompiledEntity().validator.safeParse(v1LegacyData);
assert.ok(v1Parsed.success, 'v1 legacy record without GSTIN must pass v1 validator');
await repoV1.save(v1LegacyData);
console.log('  ✅ Shifted to v1.0.0! Validated and saved legacy record without v2 fields.\n');

// 4. Querying under v1.0.0 vs v2.0.0
console.log('▶ [3/4] Querying across version boundaries...');
// Under v1, sorting by "gstin" throws diagnostic error because gstin did not exist in v1!
let threw = false;
try {
  repoV1.findMany({ sort: [{ field: 'gstin', direction: 'asc' }] });
} catch (err: any) {
  threw = true;
  assert.ok(err instanceof NandiDiagnosticError);
  assert.ok(err.message.includes('Unwhitelisted sort field: "gstin"'));
}
assert.ok(threw, 'v1.0.0 query must reject v2-only field "gstin"');

// Under v2, sorting by "gstin" succeeds perfectly:
const v2List = repoV2.findMany({ sort: [{ field: 'gstin', direction: 'asc' }] });
assert.strictEqual(v2List.length, 2, 'v2 should find both records');
console.log('  ✅ Whitelists and query builders strictly enforce the shifted version boundaries.\n');

// 5. Shifting to an invalid version throws helpful diagnostic with suggestions
console.log('▶ [4/4] Shifting to invalid version (e.g. "9.9.9")...');
threw = false;
try {
  repoV2.version('9.9.9');
} catch (err: any) {
  threw = true;
  assert.ok(err instanceof NandiDiagnosticError);
  assert.ok(err.suggestion?.includes('Shift to one of the available versions: [2.0.0, 1.0.0]'));
}
assert.ok(threw, 'Should reject unknown version with helpful suggestion');
console.log('  ✅ Unknown version rejected with available versions list: [2.0.0, 1.0.0]\n');

console.log('🎉 ALL VERSION SHIFTING TESTS PASSED SUCCESSFULLY!\n');
