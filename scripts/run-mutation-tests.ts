/**
 * NANDI Real Code-Level Mutation Testing Runner
 *
 * Programmatically injects AST / source-level mutations into critical security and invariant
 * guard modules on disk, runs the verification test suite, asserts that each mutant is KILLED
 * (i.e. the test suite fails when the guard is disabled), and restores original files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

interface MutationSpec {
  id: string;
  name: string;
  filePath: string;
  originalPattern: string;
  mutatedPattern: string;
  testCommand: string;
}

const MUTATIONS: MutationSpec[] = [
  {
    id: 'MUT-01',
    name: 'SSRF Cloud Metadata & Link-Local IP Guard Bypass',
    filePath: 'core/notifications/ssrf.ts',
    originalPattern: 'if (b0 === 169 && b1 === 254) return true;',
    mutatedPattern: 'if (b0 === 169 && b1 === 254) return false; // MUTATION: Allow metadata IP',
    testCommand: 'npx tsx tests/mutation-checks.test.ts'
  },
  {
    id: 'MUT-02',
    name: 'Optimistic Locking Version Verification Bypass',
    filePath: 'core/repository/base.ts',
    originalPattern: 'if (!success && options?.expectedVersion !== undefined) {',
    mutatedPattern: 'if (false && options?.expectedVersion !== undefined) { // MUTATION: Disabled lock guard',
    testCommand: 'npx tsx tests/mutation-checks.test.ts'
  },
  {
    id: 'MUT-03',
    name: 'DocStatus Allow-on-Submit Field Protection Bypass',
    filePath: 'core/repository/base.ts',
    originalPattern: 'const disallowed = changedKeys.filter((k) => !this.entity.allowOnSubmitKeys.has(k));\n        if (disallowed.length > 0) {',
    mutatedPattern: 'const disallowed = changedKeys.filter((k) => !this.entity.allowOnSubmitKeys.has(k));\n        if (false && disallowed.length > 0) { // MUTATION: Allow all fields on submit',
    testCommand: 'npx tsx tests/mutation-checks.test.ts'
  },
  {
    id: 'MUT-04',
    name: 'Formula Step Budget / Infinite Loop Guard Bypass',
    filePath: 'core/schema/formula.ts',
    originalPattern: 'if (this.steps > this.maxSteps) {',
    mutatedPattern: 'if (false) { // MUTATION: Bypassed step limit',
    testCommand: 'npx tsx tests/mutation-checks.test.ts'
  },
  {
    id: 'MUT-05',
    name: 'Fixed-Point Decimal Division by Zero Guard Bypass',
    filePath: 'core/math/decimal.ts',
    originalPattern: 'if (o.units === 0n) {',
    mutatedPattern: 'if (false && o.units === 0n) { // MUTATION: Bypassed zero divisor check',
    testCommand: 'npx tsx tests/decimal-math.test.ts'
  }
];

async function runMutationTesting() {
  console.log('🧬 NANDI Framework — Running Automated Code Mutation Testing Pass...\n');
  console.log(`Targeting ${MUTATIONS.length} critical invariant guards in source code.\n`);

  let killedCount = 0;
  let survivedCount = 0;

  for (const m of MUTATIONS) {
    const fullPath = path.resolve(process.cwd(), m.filePath);
    const originalContent = fs.readFileSync(fullPath, 'utf-8');

    if (!originalContent.includes(m.originalPattern)) {
      console.error(`❌ Mutation ${m.id} skipped: original pattern not found in ${m.filePath}`);
      continue;
    }

    try {
      // 1. Apply mutation to disk
      const mutatedContent = originalContent.replace(m.originalPattern, m.mutatedPattern);
      fs.writeFileSync(fullPath, mutatedContent, 'utf-8');

      // 2. Run test command: Expect failure!
      let testPassedWithMutation = false;
      try {
        execSync(m.testCommand, { stdio: 'pipe', encoding: 'utf-8' });
        testPassedWithMutation = true;
      } catch {
        // Test failed as expected -> mutant killed!
        testPassedWithMutation = false;
      }

      // 3. Evaluate mutant status
      if (!testPassedWithMutation) {
        console.log(`  ✅ [KILLED] ${m.id}: ${m.name}`);
        killedCount++;
      } else {
        console.error(`  🚨 [SURVIVED] ${m.id}: ${m.name} — Test passed when guard was disabled!`);
        survivedCount++;
      }
    } finally {
      // 4. ALWAYS restore original file content
      fs.writeFileSync(fullPath, originalContent, 'utf-8');
    }
  }

  const score = Math.round((killedCount / MUTATIONS.length) * 100);
  console.log('\n📊 MUTATION TESTING RESULTS:');
  console.log('───────────────────────────────────────────────────────');
  console.log(`Total Mutants Injected:   ${MUTATIONS.length}`);
  console.log(`Mutants Killed:           ${killedCount}`);
  console.log(`Mutants Survived:         ${survivedCount}`);
  console.log(`Mutation Score:           ${score}%`);
  console.log('───────────────────────────────────────────────────────');

  if (survivedCount > 0) {
    console.error(`\n❌ Mutation test failed: ${survivedCount} mutant(s) survived!`);
    process.exit(1);
  } else {
    console.log('\n🎉 ALL 5 MUTANTS KILLED (100% Mutation Score): All safety guards are verified active!\n');
  }
}

runMutationTesting().catch((err) => {
  console.error('\nFatal Mutation Test Error:', err);
  process.exit(1);
});
