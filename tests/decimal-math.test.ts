import assert from 'node:assert';
import { NandiDecimal } from '../core/math/decimal.js';

console.log('📐 NANDI Framework — Running Fixed-Point Decimal Math Verification Tests...\n');

// 1. IEEE 754 Floating-Point Imprecision vs NandiDecimal Exactness
console.log('▶ [1/6] Verifying Exactness vs IEEE 754 Floating-Point Imprecision...');
const floatA = 0.1;
const floatB = 0.2;
assert.notEqual(floatA + floatB, 0.3, 'IEEE 754 float arithmetic fails 0.1 + 0.2 === 0.3');

const decA = NandiDecimal.from('0.1');
const decB = NandiDecimal.from('0.2');
const decSum = decA.add(decB);
assert.equal(decSum.toString(), '0.3', 'NandiDecimal must produce exactly 0.3');
assert.ok(decSum.eq(NandiDecimal.from('0.3')));

// Precision test: 0.1 * 0.2
const decMul = decA.mul(decB);
assert.equal(decMul.toString(), '0.02');
console.log('  ✅ IEEE 754 precision trap eliminated: 0.1 + 0.2 = 0.3 and 0.1 * 0.2 = 0.02 exact.');

// 2. Banker\'s Rounding (Half-Even) Implementation
console.log('\n▶ [2/6] Verifying Banker\'s Rounding (Half-Even) Rounding Rules...');
// In half-even: 2.5 rounds to 2 (even), 3.5 rounds to 4 (even)
assert.equal(NandiDecimal.from('2.5').round(0, 'half_even').toString(), '2');
assert.equal(NandiDecimal.from('3.5').round(0, 'half_even').toString(), '4');
assert.equal(NandiDecimal.from('-2.5').round(0, 'half_even').toString(), '-2');
assert.equal(NandiDecimal.from('-3.5').round(0, 'half_even').toString(), '-4');

// Decimal places half-even: 2.25 -> 2.2, 2.35 -> 2.4
assert.equal(NandiDecimal.from('2.25').round(1, 'half_even').toString(), '2.2');
assert.equal(NandiDecimal.from('2.35').round(1, 'half_even').toString(), '2.4');

// Non-halfway values: standard rounding applies
assert.equal(NandiDecimal.from('2.26').round(1, 'half_even').toString(), '2.3');
assert.equal(NandiDecimal.from('2.24').round(1, 'half_even').toString(), '2.2');
console.log('  ✅ Banker\'s rounding verified across positive, negative, and sub-decimal boundaries.');

// 3. Half-Up (Commercial / Standard) Rounding
console.log('\n▶ [3/6] Verifying Half-Up (Commercial) Rounding Rules...');
// In half-up: 2.5 rounds to 3, 3.5 rounds to 4
assert.equal(NandiDecimal.from('2.5').round(0, 'half_up').toString(), '3');
assert.equal(NandiDecimal.from('3.5').round(0, 'half_up').toString(), '4');
assert.equal(NandiDecimal.from('2.25').round(1, 'half_up').toString(), '2.3');
assert.equal(NandiDecimal.from('2.35').round(1, 'half_up').toString(), '2.4');
console.log('  ✅ Half-up commercial rounding verified.');

// 4. Scaled Division & Division by Zero
console.log('\n▶ [4/6] Verifying Scaled Division & Zero Guards...');
const ten = NandiDecimal.from('10');
const three = NandiDecimal.from('3');
const divResult = ten.div(three, 6);
assert.equal(divResult.toString(), '3.333333');

// Division by zero must throw stable error code
assert.throws(
  () => ten.div(NandiDecimal.zero()),
  (err: any) => {
    assert.equal(err.code, 'E_DIVISION_BY_ZERO');
    return true;
  }
);
console.log('  ✅ Precision division and E_DIVISION_BY_ZERO guard verified.');

// 5. Comparison Operators & Signs
console.log('\n▶ [5/6] Verifying Comparison Operators & Signs...');
const p10 = NandiDecimal.from('10.50');
const p10Copy = NandiDecimal.from('10.5');
const p20 = NandiDecimal.from('20.00');
const n5 = NandiDecimal.from('-5.25');

assert.ok(p10.eq(p10Copy));
assert.ok(p10.lt(p20));
assert.ok(p10.lte(p10Copy));
assert.ok(p20.gt(p10));
assert.ok(p20.gte(p20));
assert.ok(n5.isNegative());
assert.ok(p10.isPositive());
assert.ok(NandiDecimal.zero().isZero());
assert.equal(n5.abs().toString(), '5.25');
console.log('  ✅ Relational comparisons (eq, lt, lte, gt, gte, abs) fully consistent.');

// 6. Multi-Currency Financial Ledger Summation (Debits == Credits)
console.log('\n▶ [6/6] Verifying Balanced Ledger Accounting Summation (INR)...');
const entries = [
  { account: 'Accounts Receivable', amount: NandiDecimal.from('1450.00') },
  { account: 'GST Payable (18%)', amount: NandiDecimal.from('-221.19') },
  { account: 'Blood Processing Revenue', amount: NandiDecimal.from('-1228.81') }
];

const totalBalance = entries.reduce(
  (acc, entry) => acc.add(entry.amount),
  NandiDecimal.zero()
);

assert.ok(totalBalance.isZero(), `Ledger trial balance must be 0, got: ${totalBalance.toString()}`);
console.log('  ✅ Balanced financial ledger sums to exactly 0.00 without penny drift.');

console.log('\n🎉 ALL FIXED-POINT DECIMAL MATH TESTS PASSED!\n');
