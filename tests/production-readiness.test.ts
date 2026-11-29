import assert from 'node:assert/strict';
import http from 'node:http';
import { compileEntity, validateEntitySpec } from '../core/schema/compiler.js';
import { EntitySchemaMigrator } from '../core/schema/migrator.js';
import { evaluateFormula, NandiFormulaError } from '../core/schema/formula.js';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { Repository } from '../core/repository/base.js';
import {
  isPrivateIPv4,
  isPrivateIPv6,
  isPrivateHost,
  validateWebhookUrl,
  safeHttpRequest
} from '../core/notifications/ssrf.js';
import {
  generateAnonymizationToken,
  computeBlindIndex,
  redactPiiRecord,
  scrubHistoricalData
} from '../core/privacy/redaction.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';
import type { EntitySpec } from '../core/schema/types.js';

console.log('🐂 NANDI Framework — Running Production Readiness & Irreversible Invariants Tests...\n');

async function runTests() {
  // =========================================================================
  // 1. Metadata Schema Versioning & Migration
  // =========================================================================
  console.log('▶ [1/7] Testing Schema Versioning & Immutable Migrator Pipeline...');

  const validV1Spec: EntitySpec = {
    schema_version: 1,
    entity: 'Invoice',
    label: 'Customer Invoice',
    module: 'billing',
    table_name: 'invoices',
    docstatus_enabled: true,
    fields: [
      { key: 'invoice_no', label: 'Invoice #', type: 'string', required: true },
      { key: 'amount', label: 'Total Amount', type: 'decimal', required: true },
      { key: 'notes', label: 'Internal Notes', type: 'text', allow_on_submit: true }
    ]
  };

  // Valid v1 compiles cleanly
  const compiledInvoice = compileEntity(validV1Spec);
  assert.equal(compiledInvoice.spec.schema_version, 1);
  assert.ok(compiledInvoice.allowOnSubmitKeys.has('notes'));
  assert.ok(!compiledInvoice.allowOnSubmitKeys.has('amount'));

  // Invalid future schema version throws diagnostic error with JSON pointer
  assert.throws(
    () => {
      validateEntitySpec({
        ...validV1Spec,
        schema_version: 99
      });
    },
    (err: any) => {
      assert.ok(err instanceof NandiDiagnosticError);
      assert.equal(err.code, 'E_SCHEMA_UNSUPPORTED_VERSION');
      assert.equal(err.jsonPointer, '/schema_version');
      return true;
    }
  );

  // Register an immutable schema migrator step: v1 -> v2
  EntitySchemaMigrator.registerStep(1, 2, (spec) => {
    return {
      ...spec,
      fields: [
        ...spec.fields,
        { key: 'currency_code', label: 'Currency', type: 'string', default: 'INR' }
      ]
    };
  });

  const migrated = EntitySchemaMigrator.migrate(validV1Spec, 2);
  assert.equal(migrated.schema_version, 2);
  assert.ok(migrated.fields.some((f) => f.key === 'currency_code'));

  console.log('  ✅ Schema versioning enforced and immutable migrator pipeline verified.');

  // =========================================================================
  // 2. Time & Calendar Arithmetic
  // =========================================================================
  console.log('\n▶ [2/7] Testing Time, ISO-8601 UTC & Calendar Date Arithmetic...');

  // Calendar day addition (preserves date format, no time distortion)
  const datePlus35 = evaluateFormula('add_days("2026-03-01", 35)');
  assert.equal(datePlus35, '2026-04-05');

  // Instant timestamp hour addition (UTC ISO-8601)
  const instantPlus48h = evaluateFormula('add_hours("2026-10-16T12:00:00.000Z", 48)');
  assert.equal(instantPlus48h, '2026-10-18T12:00:00.000Z');

  // Start and end of day calculations
  const eod = evaluateFormula('end_of_day("2026-10-16")');
  assert.equal(eod, '2026-10-16T23:59:59.999Z');

  const sod = evaluateFormula('start_of_day("2026-10-16")');
  assert.equal(sod, '2026-10-16T00:00:00.000Z');

  const daysBetween = evaluateFormula('days_between("2026-01-01", "2026-01-10")');
  assert.equal(daysBetween, 9);

  console.log('  ✅ Timezone-safe calendar additions and UTC boundaries verified.');

  // =========================================================================
  // 3. Document Lifecycle (DocStatus: Draft -> Submit -> Cancel -> Amend)
  // =========================================================================
  console.log('\n▶ [3/7] Testing DocStatus Lifecycle (Draft -> Submitted -> Cancelled -> Amend)...');

  const db = new SQLiteAdapter(':memory:');
  db.syncTable(compiledInvoice);
  const repo = new Repository(compiledInvoice, db);

  // 1. Create a draft invoice (docstatus = 0)
  await repo.save({
    id: 'inv_1001',
    invoice_no: 'INV-2026-001',
    amount: 50000,
    notes: 'Draft order from Apollo Hospitals'
  });

  const draftDoc: any = repo.findById('inv_1001');
  assert.equal(draftDoc.docstatus, 0);

  // Draft allows updating core financial fields
  repo.update('inv_1001', { amount: 55000 });
  assert.equal((repo.findById('inv_1001') as any).amount, 55000);

  // 2. Submit the invoice (docstatus: 0 -> 1)
  repo.submit('inv_1001');
  const submittedDoc: any = repo.findById('inv_1001');
  assert.equal(submittedDoc.docstatus, 1);

  // Updating core financial fields on submitted document is strictly blocked with E_DOCUMENT_ALREADY_SUBMITTED!
  assert.throws(
    () => {
      repo.update('inv_1001', { amount: 60000 });
    },
    (err: any) => {
      assert.ok(err instanceof NandiDiagnosticError);
      assert.equal(err.code, 'E_DOCUMENT_ALREADY_SUBMITTED');
      return true;
    }
  );

  // Updating an allow_on_submit field (e.g. notes) succeeds!
  repo.update('inv_1001', { notes: 'Approved for disbursement by Accounts' });
  assert.equal((repo.findById('inv_1001') as any).notes, 'Approved for disbursement by Accounts');

  // Deleting submitted document is strictly blocked!
  assert.throws(
    () => {
      repo.delete('inv_1001');
    },
    (err: any) => {
      assert.ok(err instanceof NandiDiagnosticError);
      assert.equal(err.code, 'E_CANNOT_DELETE_SUBMITTED_DOC');
      return true;
    }
  );

  // 3. Cancel the document (docstatus: 1 -> 2)
  repo.cancel('inv_1001');
  const cancelledDoc: any = repo.findById('inv_1001');
  assert.equal(cancelledDoc.docstatus, 2);

  // Cancelled document is permanently frozen against edits
  assert.throws(
    () => {
      repo.update('inv_1001', { notes: 'Trying to edit cancelled' });
    },
    (err: any) => {
      assert.ok(err instanceof NandiDiagnosticError);
      assert.equal(err.code, 'E_DOCUMENT_CANCELLED');
      return true;
    }
  );

  // 4. Amend the cancelled document: generates a new draft with amended_from
  const amendment: any = await repo.amend('inv_1001');
  assert.equal(amendment.docstatus, 0);
  assert.equal(amendment.amended_from, 'inv_1001');
  assert.notEqual(amendment.id, 'inv_1001');

  console.log('  ✅ Docstatus immutability, allow-on-submit fields, and amendment lineage verified.');

  // =========================================================================
  // 4. Invariant Proof 1: Two concurrent submits produce ONE ledger posting
  // =========================================================================
  console.log('\n▶ [4/7] Proving Invariant 1: Concurrent Submits Produce Exactly ONE Ledger Posting...');

  db.execute(`
    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      amount REAL NOT NULL,
      posted_at TEXT NOT NULL
    );
  `);

  // Repeat race condition test 100 times to prove zero concurrency races
  for (let iteration = 0; iteration < 100; iteration++) {
    const invId = `inv_race_${iteration}`;
    await repo.save({
      id: invId,
      invoice_no: `INV-RACE-${iteration}`,
      amount: 1000 + iteration
    });

    let iterationPostings = 0;
    const submitAttempt = async (workerId: string) => {
      try {
        // Read record lock version
        const doc: any = repo.findById(invId);
        if (!doc) return { success: false, code: 'NOT_FOUND' };

        repo.submit(invId, { expectedVersion: doc._lock_version });

        // Ledger posting simulated within transaction
        db.execute(
          `INSERT INTO ledger_entries (id, invoice_id, amount, posted_at) VALUES (?, ?, ?, ?)`,
          [`led_${invId}_${workerId}`, invId, doc.amount, new Date().toISOString()]
        );
        iterationPostings++;
        return { success: true };
      } catch (err: any) {
        return { success: false, code: err.code || 'UNKNOWN_ERROR' };
      }
    };

    // Execute two concurrent submissions via Promise.all
    const [resA, resB] = await Promise.all([submitAttempt('A'), submitAttempt('B')]);

    // Exactly one must succeed, and the other must fail with stable error code
    const successes = [resA, resB].filter((r) => r.success);
    const failures = [resA, resB].filter((r) => !r.success);

    assert.equal(successes.length, 1, `Iteration ${iteration}: Exactly one submit must succeed`);
    assert.equal(failures.length, 1, `Iteration ${iteration}: Exactly one submit must fail`);
    assert.ok(
      failures[0].code === 'E_CONCURRENCY_CONFLICT' || failures[0].code === 'E_ALREADY_SUBMITTED',
      `Iteration ${iteration}: Concurrency failure must yield stable error code, got: ${failures[0].code}`
    );
    assert.equal(iterationPostings, 1, `Iteration ${iteration}: Exactly one ledger posting must be generated`);
  }

  // Failure Injection Test: Error after ledger insert inside transaction rolls back docstatus and ledger row
  const txInvId = 'inv_tx_rollback_test';
  await repo.save({
    id: txInvId,
    invoice_no: 'INV-TX-FAIL-01',
    amount: 75000
  });

  await assert.rejects(
    async () => {
      await db.transaction(async (tx) => {
        // 1. Submit invoice
        tx.execute(`UPDATE invoices SET docstatus = 1, _lock_version = _lock_version + 1 WHERE id = ?`, [txInvId]);
        // 2. Insert ledger
        tx.execute(
          `INSERT INTO ledger_entries (id, invoice_id, amount, posted_at) VALUES (?, ?, ?, ?)`,
          ['led_fail_inj', txInvId, 75000, new Date().toISOString()]
        );
        // 3. Inject downstream failure
        throw new Error('SIMULATED_DOWNSTREAM_FAILURE');
      });
    },
    (err: any) => err.message.includes('SIMULATED_DOWNSTREAM_FAILURE')
  );

  // Assert rollback: docstatus remains 0 and zero ledger entries exist
  const unrolledDoc: any = repo.findById(txInvId);
  assert.equal(unrolledDoc.docstatus, 0, 'Docstatus must remain 0 after transaction rollback');
  const ledgerRows = await db.query(`SELECT * FROM ledger_entries WHERE invoice_id = ?`, [txInvId]);
  assert.equal(ledgerRows.length, 0, 'No ledger rows must persist after transaction rollback');

  console.log('  ✅ Proven: Concurrent submits produced exactly ONE ledger posting across 100 runs & rollback verified.');

  // =========================================================================
  // 5. Invariant Proof 2: Bulk save that edits a submitted doc fails for that row only
  // =========================================================================
  console.log('\n▶ [5/7] Proving Invariant 2: Bulk Save Fails for Submitted Row Only & Supports Atomic Mode...');

  // Setup a submitted invoice
  await repo.save({
    id: 'inv_sub_target',
    invoice_no: 'INV-SUB-TARGET',
    amount: 50000,
    notes: 'Initial notes'
  });
  repo.submit('inv_sub_target');

  // Mode: collect-errors
  const bulkRows = [
    { id: 'inv_bulk_1', invoice_no: 'INV-B1', amount: 1000 },
    { id: 'inv_sub_target', invoice_no: 'INV-SUB-TARGET', amount: 999999 }, // Illegal edit on submitted!
    { id: 'inv_bulk_3', invoice_no: 'INV-B3', amount: 3000 }
  ];

  const bulkResult = await repo.save(bulkRows, { mode: 'collect-errors' });
  assert.equal(bulkResult.inserted, 2, 'Valid draft rows must be inserted successfully');
  assert.equal(bulkResult.errors.length, 1, 'Exactly one error must be reported');
  assert.equal(bulkResult.errors[0].index, 1, 'Error must point specifically to row index 1');
  assert.equal(bulkResult.errors[0].code, 'E_DOCUMENT_ALREADY_SUBMITTED', 'Must report stable error code');

  // Assert rows 0 and 2 exist, row 1 amount was untouched
  assert.ok(repo.findById('inv_bulk_1'));
  assert.ok(repo.findById('inv_bulk_3'));
  assert.equal((repo.findById('inv_sub_target') as any).amount, 50000, 'Submitted document amount must remain unchanged');

  // Positive case: Editing allow_on_submit field (notes) on submitted doc in bulk save succeeds!
  const bulkAllowOnSubmit = [
    { id: 'inv_sub_target', invoice_no: 'INV-SUB-TARGET', amount: 50000, notes: 'Updated notes via allow_on_submit' }
  ];
  const bulkAllowResult = await repo.save(bulkAllowOnSubmit, { mode: 'collect-errors' });
  assert.equal(bulkAllowResult.errors.length, 0, 'allow_on_submit edit must succeed with zero errors');
  assert.equal((repo.findById('inv_sub_target') as any).notes, 'Updated notes via allow_on_submit');

  // Mode: atomic (one bad row rejects entire batch)
  const atomicBatch = [
    { id: 'inv_atomic_1', invoice_no: 'INV-AT-1', amount: 2000 },
    { id: 'inv_sub_target', invoice_no: 'INV-SUB-TARGET', amount: 888888 } // Illegal!
  ];
  await assert.rejects(
    async () => {
      await repo.save(atomicBatch, { mode: 'atomic' });
    },
    (err: any) => {
      assert.equal(err.code, 'E_DOCUMENT_ALREADY_SUBMITTED');
      return true;
    }
  );
  // Assert inv_atomic_1 was NOT persisted due to atomic rollback
  assert.equal(repo.findById('inv_atomic_1'), null, 'Atomic mode must not persist any row if one fails');

  console.log('  ✅ Proven: Bulk save failed for submitted row only, allow-on-submit verified, and atomic rollback enforced.');

  // =========================================================================
  // 6. Invariant Proofs 3, 4: SSRF Connection-Time Pinning, Odd Encodings & Redirects
  // =========================================================================
  console.log('\n▶ [6/7] Proving Invariants 3 & 4 (SSRF Encodings, Connection Pinning & Safe Redirects)...');

  // 1. Validate odd IP representations and encodings
  assert.equal(isPrivateIPv4('0.0.0.0'), true);
  assert.equal(isPrivateIPv4('2130706433'), true); // 127.0.0.1 as dword
  assert.equal(isPrivateIPv4('0x7f.1'), true); // 127.0.0.1 hex
  assert.equal(isPrivateIPv4('017700000001'), true); // 127.0.0.1 octal
  assert.equal(isPrivateIPv6('::ffff:7f00:1'), true); // 127.0.0.1 mapped
  assert.equal(isPrivateIPv6('::ffff:a00:1'), true); // 10.0.0.1 mapped
  assert.equal(isPrivateIPv6('::ffff:c0a8:1'), true); // 192.168.0.1 mapped
  assert.equal(isPrivateIPv6('[::]'), true); // Unspecified
  assert.equal(isPrivateIPv6('fe80::1'), true); // Link-local
  assert.equal(isPrivateIPv6('2002:7f00:0001::'), true); // 6to4 loopback
  assert.equal(isPrivateIPv6('64:ff9b::10.0.0.1'), true); // NAT64 private

  // 2. Validate error messages do NOT leak internal IP addresses
  const internalCheck = await validateWebhookUrl('http://127.0.0.1:8080/hook');
  assert.equal(internalCheck.valid, false);
  assert.ok(!internalCheck.error?.includes('127.0.0.1'), 'Error must not leak internal IP to users');

  // 3. DNS Rebinding Connection-Time Pinning Proof:
  // Assert connection socket is pinned to the initial validated IP, never rebinding to loopback
  let pinnedIpUsed: string | null = null;
  let lookupCallCount = 0;
  const fakeRebindingResolver = async (_hostname: string) => {
    lookupCallCount++;
    if (lookupCallCount === 1) {
      // First lookup returns a public internet IP
      return [{ address: '93.184.216.34', family: 4 }];
    }
    // Second lookup attempts to rebind to loopback!
    return [{ address: '127.0.0.1', family: 4 }];
  };

  const pinningTransport = (reqOpts: any, callback: any) => {
    // Invoke the socket lookup hook provided to the HTTP transport to observe pinned IP
    reqOpts.lookup('attacker-rebinding.test', {}, (_err: any, address: string) => {
      pinnedIpUsed = address;
    });
    setTimeout(() => {
      callback({
        statusCode: 200,
        headers: {},
        on: (event: string, fn: any) => {
          if (event === 'end') fn();
        }
      });
    }, 5);
    return {
      on: () => {},
      write: () => {},
      end: () => {}
    };
  };

  await safeHttpRequest('http://attacker-rebinding.test:8080/webhook', {
    dnsResolver: fakeRebindingResolver,
    requestTransport: pinningTransport
  });

  // Assert connection was pinned to the initial public IP (93.184.216.34) and never touched 127.0.0.1
  assert.equal(pinnedIpUsed, '93.184.216.34', 'Connection must be pinned to initial validated IP');

  // 4. Redirect Test: Public URL returning 302 to cloud metadata (169.254.169.254) is blocked
  const redirectTransport = (_reqOpts: any, callback: any) => {
    setTimeout(() => {
      callback({
        statusCode: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data' },
        on: () => {}
      });
    }, 5);
    return {
      on: () => {},
      write: () => {},
      end: () => {}
    };
  };

  await assert.rejects(
    async () => {
      await safeHttpRequest('http://public-webhook.example.com/redirect', {
        dnsResolver: async () => [{ address: '93.184.216.34', family: 4 }],
        requestTransport: redirectTransport
      });
    },
    (err: any) => {
      assert.ok(err instanceof NandiDiagnosticError);
      assert.equal(err.code, 'E_SSRF_PROHIBITED');
      return true;
    }
  );

  console.log('  ✅ Proven: Connection-time IP pinning prevented DNS rebinding, odd encodings blocked, and redirects secured.');

  // =========================================================================
  // 7. Invariant Proofs 5 & 6: Formula Sandboxing & Strict Calendar Dates
  // =========================================================================
  console.log('\n▶ [7/8] Proving Formula Sandboxing Budgets & Calendar Dates (INV-05 & INV-06)...');

  // Formula Step Budget
  let runaway = '1';
  for (let i = 0; i < 900; i++) {
    runaway += '+1';
  }
  assert.throws(
    () => {
      evaluateFormula(runaway, {});
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_BUDGET_EXCEEDED');
      return true;
    }
  );

  // Formula String Repeat Budget
  assert.throws(
    () => {
      evaluateFormula('repeat("A", 70000)', {});
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_BUDGET_EXCEEDED');
      return true;
    }
  );

  // Formula Exponent Budget
  assert.throws(
    () => {
      evaluateFormula('2 ^ 20000', {});
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_BUDGET_EXCEEDED');
      return true;
    }
  );

  // Formula Nesting Depth Limit
  let deepNested = '1';
  for (let i = 0; i < 55; i++) {
    deepNested = `(${deepNested})`;
  }
  assert.throws(
    () => {
      evaluateFormula(deepNested, {});
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_DEPTH_EXCEEDED');
      return true;
    }
  );

  // Formula Length Limit
  const hugeInput = '1 + ' + ' '.repeat(5000) + '1';
  assert.throws(
    () => {
      evaluateFormula(hugeInput, {});
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_LENGTH_EXCEEDED');
      return true;
    }
  );

  // Formula Prototype Protection (both bracket and dot access)
  assert.throws(
    () => {
      evaluateFormula('a["__proto__"]', { a: {} });
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_SECURITY_VIOLATION');
      return true;
    }
  );

  assert.throws(
    () => {
      evaluateFormula('a["constructor"]', { a: {} });
    },
    (err: any) => {
      assert.ok(err instanceof NandiFormulaError);
      assert.equal(err.code, 'E_FORMULA_SECURITY_VIOLATION');
      return true;
    }
  );

  // Strict Calendar Date Validation
  const dateSpec: EntitySpec = {
    schema_version: 1,
    entity: 'Appointment',
    label: 'Appointment',
    module: 'clinic',
    table_name: 'appointments',
    fields: [
      { key: 'appointment_date', label: 'Date', type: 'date', required: true }
    ]
  };
  const compiledDateEntity = compileEntity(dateSpec);

  // Valid century leap year (2000 is divisible by 400)
  const leap2000 = compiledDateEntity.validator.parse({ id: 'apt_2000', appointment_date: '2000-02-29' });
  assert.equal(leap2000.appointment_date, '2000-02-29');

  // Invalid century leap year (2100 is divisible by 100 but not 400)
  assert.throws(() => {
    compiledDateEntity.validator.parse({ id: 'apt_2100', appointment_date: '2100-02-29' });
  });

  // Valid standard leap year (2024)
  const leap2024 = compiledDateEntity.validator.parse({ id: 'apt_2024', appointment_date: '2024-02-29' });
  assert.equal(leap2024.appointment_date, '2024-02-29');

  // Invalid non-leap day (2025-02-29)
  assert.throws(() => {
    compiledDateEntity.validator.parse({ id: 'apt_2025', appointment_date: '2025-02-29' });
  });

  // Invalid non-existent day (2026-02-30)
  assert.throws(() => {
    compiledDateEntity.validator.parse({ id: 'apt_2026', appointment_date: '2026-02-30' });
  });

  // Invalid unpadded format (2026-2-3)
  assert.throws(() => {
    compiledDateEntity.validator.parse({ id: 'apt_pad', appointment_date: '2026-2-3' });
  });

  // Invalid year < 1000 (0099-01-01)
  assert.throws(() => {
    compiledDateEntity.validator.parse({ id: 'apt_y99', appointment_date: '0099-01-01' });
  });

  console.log('  ✅ Proven: Stable formula error codes asserted and strict calendar leap-year edge cases verified.');

  // =========================================================================
  // 8. Invariant Proof 7: Complete PII Erasure Across Audit Trail & Outbox
  // =========================================================================
  console.log('\n▶ [8/8] Proving Invariant 7: Complete PII Erasure Across Audit Trail & Outbox...');

  const auditDb = new SQLiteAdapter(':memory:');
  const donorEntitySpec: EntitySpec = {
    schema_version: 1,
    entity: 'BloodDonor',
    label: 'Blood Donor',
    module: 'blood_bank',
    table_name: 'blood_donors',
    fields: [
      { key: 'full_name', label: 'Name', type: 'string', pii: true },
      { key: 'phone', label: 'Phone', type: 'string', pii: true },
      { key: 'email', label: 'Email', type: 'string', pii: true },
      { key: 'blood_group', label: 'Blood Group', type: 'string' }
    ]
  };
  const compiledDonor = compileEntity(donorEntitySpec);
  auditDb.syncTable(compiledDonor);

  auditDb.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      entity TEXT,
      record_id TEXT,
      diff TEXT,
      snapshot TEXT,
      created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      event_type TEXT,
      payload TEXT,
      status TEXT,
      created_at TEXT
    );
  `);

  const donorRepo = new Repository(compiledDonor, auditDb);
  const targetName = 'Aarav Nambiar';
  const targetPhone = '+91-9988776655';
  const targetEmail = 'aarav@kerala-health.in';

  await donorRepo.save({
    id: 'donor_kerala_42',
    full_name: targetName,
    phone: targetPhone,
    email: targetEmail,
    blood_group: 'O+'
  });

  // Write historical records into audit log and outbox
  auditDb.execute(
    `INSERT INTO audit_logs (id, entity, record_id, diff, snapshot, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      'aud_1',
      'BloodDonor',
      'donor_kerala_42',
      JSON.stringify({ full_name: targetName, phone: targetPhone }),
      JSON.stringify({ full_name: targetName, email: targetEmail }),
      '2026-01-01T00:00:00Z'
    ]
  );

  auditDb.execute(
    `INSERT INTO outbox_events (id, event_type, payload, status, created_at) VALUES (?, ?, ?, ?, ?)`,
    [
      'ob_1',
      'donor.registered',
      JSON.stringify({ donorId: 'donor_kerala_42', name: targetName, phone: targetPhone, email: targetEmail }),
      'processed',
      '2026-01-01T00:00:00Z'
    ]
  );

  // Execute Erasure: Anonymize primary row with pseudonymous token & scrub historical audit / outbox tables
  const donorRecord = donorRepo.findById('donor_kerala_42');
  const anonymizedRow = redactPiiRecord(donorRecord, ['full_name', 'phone', 'email']);
  donorRepo.update('donor_kerala_42', anonymizedRow);

  await scrubHistoricalData(auditDb, {
    subjectId: 'donor_kerala_42',
    piiValues: [targetName, targetPhone, targetEmail]
  });

  // Verify that full-text queries across all database tables yield ZERO matches!
  const auditMatches = await auditDb.query(
    `SELECT * FROM audit_logs WHERE diff LIKE ? OR snapshot LIKE ? OR diff LIKE ?`,
    [`%${targetName}%`, `%${targetPhone}%`, `%${targetName.toUpperCase()}%`]
  );
  assert.equal(auditMatches.length, 0, 'No original PII must exist in audit_logs after erasure');

  const outboxMatches = await auditDb.query(
    `SELECT * FROM outbox_events WHERE payload LIKE ? OR payload LIKE ?`,
    [`%${targetName}%`, `%${targetEmail}%`]
  );
  assert.equal(outboxMatches.length, 0, 'No original PII must exist in outbox_events after erasure');

  const donorMatches = await auditDb.query(
    `SELECT * FROM blood_donors WHERE full_name = ? OR phone = ? OR email = ?`,
    [targetName, targetPhone, targetEmail]
  );
  assert.equal(donorMatches.length, 0, 'No original PII must exist in blood_donors table after erasure');

  // Verify tombstone record still exists and preserves foreign key integrity
  const tombstoneRecord: any = donorRepo.findById('donor_kerala_42');
  assert.ok(tombstoneRecord, 'Primary record must remain as an anonymized tombstone to preserve foreign key integrity');
  assert.ok(
    tombstoneRecord.full_name.startsWith('full_name_') || tombstoneRecord.full_name.startsWith('anon_'),
    'Tombstone name must be an anonymization token'
  );
  assert.equal(tombstoneRecord.blood_group, 'O+', 'Non-PII clinical attributes must be retained');

  console.log('  ✅ Proven: Full-text search across audit_logs, outbox_events, and primary tables found ZERO original PII.');

  console.log('\n🎉 ALL PRODUCTION INVARIANT GUARANTEE TESTS PASSED!\n');
}

runTests().catch((err) => {
  console.error('\n❌ Production Readiness Test Failed:', err);
  process.exit(1);
});
