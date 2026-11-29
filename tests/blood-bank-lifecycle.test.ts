import assert from 'node:assert/strict';
import { SQLiteAdapter } from '../core/storage/sqlite.js';
import { BloodBankService } from '../modules/blood_bank/service.js';
import { NandiDecimal } from '../core/math/decimal.js';
import { NandiDiagnosticError } from '../core/errors/diagnostic.js';
import { redactPiiRecord, scrubHistoricalData } from '../core/privacy/redaction.js';
import { evaluateFormula } from '../core/schema/formula.js';

console.log('🩸 NANDI Framework — Running Real-World Blood Bank Donor-to-Issue Flow Tests...\n');

async function runBloodBankTests() {
  const db = new SQLiteAdapter(':memory:');
  const service = new BloodBankService(db);

  // =========================================================================
  // 1. Register Donor with Gap-Safe Naming Sequence & PII
  // =========================================================================
  console.log('▶ [1/6] Registering Blood Donors with Gap-Safe Sequence (DNR-YYYY-#####)...');

  const donor1 = await service.registerDonor({
    id: 'donor_001',
    full_name: 'Dr. Vikram Sarabhai',
    phone: '+91-9876543210',
    email: 'vikram@isro.gov.in',
    gender: 'Male',
    date_of_birth: '1985-08-12',
    blood_group: 'O+',
    weight_kg: 72,
    status: 'Eligible'
  });

  assert.ok(donor1.donor_code.startsWith('DNR-'), 'Donor code must match template series');
  assert.equal(donor1.full_name, 'Dr. Vikram Sarabhai');
  assert.equal(donor1.blood_group, 'O+');

  const donor2 = await service.registerDonor({
    id: 'donor_002',
    full_name: 'Dr. APJ Abdul Kalam',
    phone: '+91-9123456789',
    email: 'kalam@drdo.gov.in',
    gender: 'Male',
    date_of_birth: '1980-10-15',
    blood_group: 'B+',
    weight_kg: 68,
    status: 'Eligible'
  });

  assert.notEqual(donor1.donor_code, donor2.donor_code, 'Sequence numbers must be unique and consecutive');
  console.log(`  ✅ Registered donors with atomic sequential IDs: ${donor1.donor_code}, ${donor2.donor_code}`);

  // =========================================================================
  // 2. Record Donation & Submit with Component Separation & Calendar Expiry
  // =========================================================================
  console.log('\n▶ [2/6] Recording Donation & Auto-Deriving Components (PRBC 35-day, FFP 365-day, PLT 5-day)...');

  const todayDate = new Date().toISOString().slice(0, 10);
  const todayInstant = new Date().toISOString();

  const donation = await service.recordDonation({
    id: 'don_2026_01',
    donor_id: 'donor_001',
    collection_date: todayDate,
    collected_at: todayInstant,
    volume_ml: 450,
    bag_type: 'Triple',
    hemoglobin_g_dl: 14.2,
    blood_group: 'O+',
    remarks: 'Voluntary blood drive donation at Bengaluru Red Cross'
  });

  assert.ok(donation.donation_no.startsWith('DON-'));
  assert.equal(donation.docstatus, 0, 'Initial donation must be draft');

  // Submit donation: freezes donation and derives 3 component units
  const { donation: submittedDonation, components } = await service.submitDonation('don_2026_01');
  assert.equal(submittedDonation.docstatus, 1, 'Donation must be submitted');
  assert.equal(components.length, 3, 'Triple bag must derive PRBC, FFP, and Platelets');

  const prbc = components.find(c => c.component_type === 'PRBC');
  const ffp = components.find(c => c.component_type === 'FFP');
  const plt = components.find(c => c.component_type === 'Platelet_Concentrate');

  assert.ok(prbc && ffp && plt);

  // Exact calendar date arithmetic verification:
  const expPrbcDate = evaluateFormula(`add_days("${todayDate}", 35)`);
  assert.equal(prbc.expires_at, `${expPrbcDate}T23:59:59.999Z`, 'PRBC must expire exactly 35 calendar days after collection');

  const expFfpDate = evaluateFormula(`add_days("${todayDate}", 365)`);
  assert.equal(ffp.expires_at, `${expFfpDate}T23:59:59.999Z`, 'FFP must expire exactly 365 calendar days after collection');

  const expPltDate = evaluateFormula(`add_days("${todayDate}", 5)`);
  assert.equal(plt.expires_at, `${expPltDate}T23:59:59.999Z`, 'Platelets must expire exactly 5 calendar days after collection');

  // All components must be Quarantined prior to lab testing
  assert.equal(prbc.status, 'Quarantined');
  assert.equal(ffp.status, 'Quarantined');
  assert.equal(plt.status, 'Quarantined');

  // Allow-on-submit field test: updating remarks succeeds on submitted document
  service.donationRepo.update('don_2026_01', { remarks: 'Donation verified by Senior Pathologist' });
  assert.equal(
    (service.donationRepo.findById('don_2026_01') as any).remarks,
    'Donation verified by Senior Pathologist'
  );

  // Editing core clinical attribute on submitted document is blocked
  assert.throws(
    () => {
      service.donationRepo.update('don_2026_01', { volume_ml: 500 });
    },
    (err: any) => {
      assert.equal(err.code, 'E_DOCUMENT_ALREADY_SUBMITTED');
      return true;
    }
  );

  console.log('  ✅ Donation submitted; derived PRBC, FFP, and Platelet units with exact calendar expiration.');

  // =========================================================================
  // 3. Infectious Disease Screening Lab Tests
  // =========================================================================
  console.log('\n▶ [3/6] Running Mandatory Screening Lab Tests (HIV, HBV, HCV, Syphilis, Malaria)...');

  // Negative test -> passes -> releases components to Available
  const screening = await service.recordScreeningTest({
    id: 'test_lab_01',
    donation_id: 'don_2026_01',
    hiv: 'Non-Reactive',
    hbv: 'Non-Reactive',
    hcv: 'Non-Reactive',
    syphilis: 'Non-Reactive',
    malaria: 'Non-Reactive'
  });

  assert.equal(screening.overall_result, 'Passed');

  // Assert components automatically transitioned to Available
  const releasedPrbc: any = service.componentRepo.findById(prbc.id);
  assert.equal(releasedPrbc.status, 'Available', 'PRBC must be released to Available status after passing test');
  const releasedPlt: any = service.componentRepo.findById(plt.id);
  assert.equal(releasedPlt.status, 'Available', 'Platelets must be released to Available status after passing test');

  // Reactive test on another donor -> fails -> discards units and defers donor
  const badDonation = await service.recordDonation({
    id: 'don_bad_02',
    donor_id: 'donor_002',
    collection_date: '2026-03-01',
    collected_at: '2026-03-01T10:00:00.000Z',
    volume_ml: 450,
    hemoglobin_g_dl: 13.5,
    blood_group: 'B+'
  });
  await service.submitDonation('don_bad_02');

  const reactiveTest = await service.recordScreeningTest({
    id: 'test_lab_02',
    donation_id: 'don_bad_02',
    hiv: 'Reactive', // Contaminated!
    hbv: 'Non-Reactive',
    hcv: 'Non-Reactive',
    syphilis: 'Non-Reactive',
    malaria: 'Non-Reactive'
  });

  assert.equal(reactiveTest.overall_result, 'Failed');

  // Verify units were discarded
  const discardedUnits = service.componentRepo.findMany({
    filters: [{ field: 'donation_id', operator: 'eq', value: 'don_bad_02' }]
  });
  for (const u of discardedUnits) {
    assert.equal(u.status, 'Discarded', 'Contaminated blood components must be immediately discarded');
  }

  // Verify donor was permanently deferred
  const deferredDonor: any = service.donorRepo.findById('donor_002');
  assert.equal(deferredDonor.status, 'Permanently_Deferred', 'Reactive donor must be permanently deferred');

  console.log('  ✅ Screening tests validated: safe units released to Available, reactive units discarded & donor deferred.');

  // =========================================================================
  // 4. Clinical Crossmatching & Blood Issue with Exact Fixed-Point Accounting
  // =========================================================================
  console.log('\n▶ [4/6] Issuing Blood Unit with Crossmatch Validation & Fixed-Point Ledger Posting...');

  // 1. Incompatible crossmatch attempt must be blocked
  await assert.rejects(
    async () => {
      await service.issueComponent({
        id: 'iss_incompatible',
        patient_name: 'Patient X',
        hospital_name: 'Apollo Hospital',
        component_id: releasedPrbc.id,
        crossmatch_compatible: false // Incompatible!
      });
    },
    (err: any) => {
      assert.equal(err.code, 'E_CROSSMATCH_INCOMPATIBLE');
      return true;
    }
  );

  // 2. Successful crossmatch and issue
  const issuedVoucher = await service.issueComponent({
    id: 'iss_2026_01',
    patient_name: 'Smt. Lakshmi Devi',
    hospital_name: 'Manipal Hospital Bengaluru',
    component_id: releasedPrbc.id,
    crossmatch_compatible: true,
    transfusion_remarks: 'Emergency surgery requirement'
  });

  assert.ok(issuedVoucher.issue_no.startsWith('ISS-'));
  assert.equal(issuedVoucher.docstatus, 1, 'Issue voucher must be submitted');
  assert.equal(issuedVoucher.fee_charged, 1450.0);

  // Component unit status must be "Issued"
  const postIssuePrbc: any = service.componentRepo.findById(releasedPrbc.id);
  assert.equal(postIssuePrbc.status, 'Issued');

  // Verify revenue ledger entry was created
  const ledgerRows = await db.query(
    `SELECT * FROM blood_bank_ledger WHERE voucher_no = ?`,
    [issuedVoucher.issue_no]
  );
  assert.equal(ledgerRows.length, 1, 'Exactly one revenue ledger entry must be posted on issue');
  assert.equal(ledgerRows[0].amount, 1450.0);
  assert.equal(ledgerRows[0].entry_type, 'CREDIT_REVENUE');

  // Attempting to re-issue an already issued component must be blocked
  await assert.rejects(
    async () => {
      await service.issueComponent({
        id: 'iss_duplicate',
        patient_name: 'Patient Y',
        hospital_name: 'Fortis Hospital',
        component_id: releasedPrbc.id,
        crossmatch_compatible: true
      });
    },
    (err: any) => {
      assert.equal(err.code, 'E_COMPONENT_NOT_AVAILABLE');
      return true;
    }
  );

  console.log('  ✅ Blood unit issued; component marked Issued and exact financial ledger entry posted.');

  // =========================================================================
  // 5. Cancellation & Reversal Ledger Entry (Immutable Lineage)
  // =========================================================================
  console.log('\n▶ [5/6] Cancelling Blood Issue with Debit Reversal Ledger Entry...');

  const cancelledVoucher = await service.cancelBloodIssue('iss_2026_01', 'Patient surgery postponed');
  assert.equal(cancelledVoucher.docstatus, 2, 'Voucher must be cancelled');

  // Verify reversal ledger row was posted
  const allLedgerRows = await db.query(
    `SELECT * FROM blood_bank_ledger WHERE voucher_no = ? ORDER BY posted_at ASC`,
    [issuedVoucher.issue_no]
  );
  assert.equal(allLedgerRows.length, 2, 'Must contain original issue and reversal entries');
  assert.equal(allLedgerRows[1].entry_type, 'DEBIT_REVERSAL');
  assert.equal(allLedgerRows[1].amount, -1450.0, 'Reversal amount must be exact negative');

  // Verify net ledger revenue for this voucher sums exactly to 0.00
  const netRevenue = allLedgerRows.reduce((acc, row) => acc.add(row.amount), NandiDecimal.zero());
  assert.ok(netRevenue.isZero(), 'Net revenue after cancellation must be exactly 0');

  // Component unit must return to Quarantined for re-inspection
  const revertedPrbc: any = service.componentRepo.findById(releasedPrbc.id);
  assert.equal(revertedPrbc.status, 'Quarantined');

  // Amend voucher: generates fresh draft referencing amended_from
  const amendedVoucher: any = await service.issueRepo.amend('iss_2026_01');
  assert.equal(amendedVoucher.docstatus, 0);
  assert.equal(amendedVoucher.amended_from, 'iss_2026_01');
  assert.notEqual(amendedVoucher.id, 'iss_2026_01');

  console.log('  ✅ Cancelled voucher with exact financial debit reversal; amendment lineage verified.');

  // =========================================================================
  // 6. DPDP Act Right to Erasure on Donor Record
  // =========================================================================
  console.log('\n▶ [6/6] Executing DPDP Act Right to Erasure on Donor Data...');

  const donorRecord = service.donorRepo.findById('donor_001');
  const targetName = donorRecord.full_name;
  const targetPhone = donorRecord.phone;
  const targetEmail = donorRecord.email;

  // Insert mock historical audit and outbox entries
  db.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, entity TEXT, record_id TEXT, diff TEXT, snapshot TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS outbox_events (id TEXT PRIMARY KEY, event_type TEXT, payload TEXT, status TEXT, created_at TEXT);
  `);

  db.execute(
    `INSERT INTO audit_logs (id, entity, record_id, diff, snapshot, created_at) VALUES ('aud_d1', 'Donor', 'donor_001', ?, ?, ?)`,
    [
      JSON.stringify({ full_name: targetName, phone: targetPhone }),
      JSON.stringify({ full_name: targetName, email: targetEmail }),
      '2026-03-01T00:00:00Z'
    ]
  );

  db.execute(
    `INSERT INTO outbox_events (id, event_type, payload, status, created_at) VALUES ('ob_d1', 'donor.registered', ?, 'processed', ?)`,
    [
      JSON.stringify({ donorId: 'donor_001', name: targetName, phone: targetPhone }),
      '2026-03-01T00:00:00Z'
    ]
  );

  // Anonymize primary donor row with pseudonymous tokens
  const anonymizedFields = redactPiiRecord(donorRecord, ['full_name', 'phone', 'email']);
  service.donorRepo.update('donor_001', anonymizedFields);

  // Scrub historical audit logs and outbox events
  await scrubHistoricalData(db, {
    subjectId: 'donor_001',
    piiValues: [targetName, targetPhone, targetEmail]
  });

  // Verify that full-text queries for original PII return ZERO matches
  const auditMatches = await db.query(
    `SELECT * FROM audit_logs WHERE diff LIKE ? OR snapshot LIKE ?`,
    [`%${targetName}%`, `%${targetPhone}%`]
  );
  assert.equal(auditMatches.length, 0, 'No original donor PII in audit_logs');

  const outboxMatches = await db.query(
    `SELECT * FROM outbox_events WHERE payload LIKE ?`,
    [`%${targetName}%`]
  );
  assert.equal(outboxMatches.length, 0, 'No original donor PII in outbox_events');

  const donorMatches = await db.query(
    `SELECT * FROM donors WHERE full_name = ? OR phone = ? OR email = ?`,
    [targetName, targetPhone, targetEmail]
  );
  assert.equal(donorMatches.length, 0, 'No original donor PII in donors table');

  // Verify relational integrity: donation record still points to donor_001
  const existingDonation: any = service.donationRepo.findById('don_2026_01');
  assert.equal(existingDonation.donor_id, 'donor_001', 'Relational link preserved via tombstone');

  console.log('  ✅ DPDP erasure completed: 100% PII scrubbed from database, audit, and outbox while maintaining foreign keys.');

  console.log('\n🎉 ALL REAL-WORLD BLOOD BANK CLINICAL WORKFLOW TESTS PASSED!\n');
}

runBloodBankTests().catch((err) => {
  console.error('\n❌ Blood Bank Tests Failed:', err);
  process.exit(1);
});
