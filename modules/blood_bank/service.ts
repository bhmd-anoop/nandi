/**
 * NANDI Real-World Blood Bank Management Service
 *
 * Implements the end-to-end clinical workflow:
 * Donor Registration -> Donation -> Component Separation -> Infectious Disease Screening -> Crossmatching & Blood Issue
 *
 * Demonstrates:
 * - Gap-safe atomic naming sequences (DNR-, DON-, ISS-)
 * - Calendar date arithmetic (PRBC 35-day, Platelets 5-day, FFP 365-day expiry)
 * - DocStatus lifecycle (Draft -> Submitted -> Cancelled -> Amend)
 * - Exact fixed-point decimal financial accounting (NandiDecimal)
 * - Atomic transactional integrity and reversal ledger entries
 */

import type { IDatabaseAdapter } from '../../core/storage/adapter.js';
import { Repository } from '../../core/repository/base.js';
import { compileEntity } from '../../core/schema/compiler.js';
import { DocumentSequenceEngine } from '../../core/schema/sequence.js';
import { NandiDecimal } from '../../core/math/decimal.js';
import { evaluateFormula } from '../../core/schema/formula.js';
import { NandiDiagnosticError } from '../../core/errors/diagnostic.js';
import { BloodBankSettings, DEFAULT_BLOOD_BANK_SETTINGS } from './settings.js';

import donorSpec from './entities/donor.json' with { type: 'json' };
import donationSpec from './entities/donation.json' with { type: 'json' };
import screeningSpec from './entities/screening_test.json' with { type: 'json' };
import componentSpec from './entities/blood_component.json' with { type: 'json' };
import issueSpec from './entities/blood_issue.json' with { type: 'json' };

export class BloodBankService {
  public donorRepo: Repository<any>;
  public donationRepo: Repository<any>;
  public screeningRepo: Repository<any>;
  public componentRepo: Repository<any>;
  public issueRepo: Repository<any>;
  public settings: BloodBankSettings;

  constructor(private adapter: IDatabaseAdapter, customSettings?: Partial<BloodBankSettings>) {
    this.settings = { ...DEFAULT_BLOOD_BANK_SETTINGS, ...customSettings };
    const compiledDonor = compileEntity(donorSpec as any);
    const compiledDonation = compileEntity(donationSpec as any);
    const compiledScreening = compileEntity(screeningSpec as any);
    const compiledComponent = compileEntity(componentSpec as any);
    const compiledIssue = compileEntity(issueSpec as any);

    this.adapter.syncTable(compiledDonor);
    this.adapter.syncTable(compiledDonation);
    this.adapter.syncTable(compiledScreening);
    this.adapter.syncTable(compiledComponent);
    this.adapter.syncTable(compiledIssue);

    this.donorRepo = new Repository(compiledDonor, adapter);
    this.donationRepo = new Repository(compiledDonation, adapter);
    this.screeningRepo = new Repository(compiledScreening, adapter);
    this.componentRepo = new Repository(compiledComponent, adapter);
    this.issueRepo = new Repository(compiledIssue, adapter);

    // Ledger table for financial and unit audit trail
    this.adapter.execute(`
      CREATE TABLE IF NOT EXISTS blood_bank_ledger (
        id TEXT PRIMARY KEY,
        voucher_no TEXT NOT NULL,
        voucher_type TEXT NOT NULL,
        component_no TEXT NOT NULL,
        blood_group TEXT NOT NULL,
        amount REAL NOT NULL,
        entry_type TEXT NOT NULL,
        posted_at TEXT NOT NULL
      )
    `);
  }

  /**
   * Registers a new blood donor with atomic sequence DNR-.YYYY.-.#####
   */
  public async registerDonor(donorData: any): Promise<any> {
    const donorCode = await DocumentSequenceEngine.next(this.adapter, 'DNR-.YYYY.-.#####');
    const record = {
      ...donorData,
      donor_code: donorCode
    };
    await this.donorRepo.save(record);
    return this.donorRepo.findById(record.id || donorData.id);
  }

  /**
   * Records a blood donation session (Draft, docstatus = 0) with sequence DON-.YYYY.-.#####
   */
  public async recordDonation(donationData: any): Promise<any> {
    const donationNo = await DocumentSequenceEngine.next(this.adapter, 'DON-.YYYY.-.#####');
    const record = {
      ...donationData,
      donation_no: donationNo,
      status: 'Collected',
      docstatus: 0
    };
    await this.donationRepo.save(record);
    return this.donationRepo.findById(record.id || donationData.id);
  }

  /**
   * Submits a donation session:
   * 1. docstatus 0 -> 1 (frozen)
   * 2. Automatically derives components with exact calendar expiration math:
   *    - Packed Red Blood Cells (PRBC): 35 calendar days
   *    - Fresh Frozen Plasma (FFP): 365 calendar days
   *    - Platelets: 5 calendar days
   * 3. Components initialized in "Quarantined" status awaiting screening lab tests.
   */
  public async submitDonation(donationId: string): Promise<{ donation: any; components: any[] }> {
    const donation: any = this.donationRepo.findById(donationId);
    if (!donation) throw new Error(`Donation "${donationId}" not found`);

    // Submit the donation document
    this.donationRepo.submit(donationId);

    const collectionDate = donation.collection_date; // YYYY-MM-DD
    const bloodGroup = donation.blood_group;

    // Component Expiry Arithmetic derived from Medical Officer reviewed settings
    const prbcRule = this.settings.components['PRBC'];
    const ffpRule = this.settings.components['FFP'];
    const pltRule = this.settings.components['Platelet_Concentrate'];

    const prbcExpiryDate = evaluateFormula(`add_days("${collectionDate}", ${prbcRule.shelfLifeDays})`);
    const prbcExpiresAt = evaluateFormula(`end_of_day("${prbcExpiryDate}")`);

    const ffpExpiryDate = evaluateFormula(`add_days("${collectionDate}", ${ffpRule.shelfLifeDays})`);
    const ffpExpiresAt = evaluateFormula(`end_of_day("${ffpExpiryDate}")`);

    const pltExpiryDate = evaluateFormula(`add_days("${collectionDate}", ${pltRule.shelfLifeDays})`);
    const pltExpiresAt = evaluateFormula(`end_of_day("${pltExpiryDate}")`);

    const componentDefs = [
      {
        id: `comp_${donationId}_prbc`,
        component_no: `${donation.donation_no}-PRBC`,
        donation_id: donationId,
        component_type: 'PRBC',
        blood_group: bloodGroup,
        volume_ml: prbcRule.standardVolumeMl,
        storage_location: prbcRule.defaultStorageLocation,
        collected_date: collectionDate,
        expires_at: prbcExpiresAt,
        status: 'Quarantined',
        processing_fee: prbcRule.processingFeeINR
      },
      {
        id: `comp_${donationId}_ffp`,
        component_no: `${donation.donation_no}-FFP`,
        donation_id: donationId,
        component_type: 'FFP',
        blood_group: bloodGroup,
        volume_ml: ffpRule.standardVolumeMl,
        storage_location: ffpRule.defaultStorageLocation,
        collected_date: collectionDate,
        expires_at: ffpExpiresAt,
        status: 'Quarantined',
        processing_fee: ffpRule.processingFeeINR
      },
      {
        id: `comp_${donationId}_plt`,
        component_no: `${donation.donation_no}-PLT`,
        donation_id: donationId,
        component_type: 'Platelet_Concentrate',
        blood_group: bloodGroup,
        volume_ml: pltRule.standardVolumeMl,
        storage_location: pltRule.defaultStorageLocation,
        collected_date: collectionDate,
        expires_at: pltExpiresAt,
        status: 'Quarantined',
        processing_fee: pltRule.processingFeeINR
      }
    ];

    await this.componentRepo.save(componentDefs, { mode: 'atomic' });

    return {
      donation: this.donationRepo.findById(donationId),
      components: componentDefs.map(c => this.componentRepo.findById(c.id))
    };
  }

  /**
   * Records screening laboratory results (HIV, HBV, HCV, Syphilis, Malaria).
   * - If all negative: overall_result = Passed -> Components released to "Available".
   * - If any reactive: overall_result = Failed -> Components marked "Discarded", Donor permanently deferred.
   */
  public async recordScreeningTest(testData: any): Promise<any> {
    const isReactive =
      testData.hiv === 'Reactive' ||
      testData.hbv === 'Reactive' ||
      testData.hcv === 'Reactive' ||
      testData.syphilis === 'Reactive' ||
      testData.malaria === 'Reactive';

    const overallResult = isReactive ? 'Failed' : 'Passed';
    const testNo = await DocumentSequenceEngine.next(this.adapter, 'TEST-.YYYY.-.#####');

    const testRecord = {
      ...testData,
      test_no: testNo,
      overall_result: overallResult,
      tested_at: new Date().toISOString()
    };

    await this.screeningRepo.save(testRecord);

    // Update associated components
    const components = this.componentRepo.findMany({
      filters: [{ field: 'donation_id', operator: 'eq', value: testData.donation_id }]
    });

    for (const comp of components) {
      if (comp.status === 'Quarantined') {
        const nextStatus = overallResult === 'Passed' ? 'Available' : 'Discarded';
        this.componentRepo.update(comp.id, { status: nextStatus });
      }
    }

    // If failed, defer donor
    if (isReactive) {
      const donation: any = this.donationRepo.findById(testData.donation_id);
      if (donation && donation.donor_id) {
        this.donorRepo.update(donation.donor_id, {
          status: 'Permanently_Deferred',
          deferral_reason: `Infectious disease test reactive on donation ${donation.donation_no}`
        });
      }
    }

    return testRecord;
  }

  /**
   * Issues a blood component to a patient/hospital:
   * 1. Validates component exists, is "Available", and has not expired.
   * 2. Validates crossmatch compatibility.
   * 3. Calculates exact fee via NandiDecimal fixed-point math.
   * 4. Updates component status to "Issued".
   * 5. Submits BloodIssue (docstatus = 1) with sequence ISS-.YYYY.-.#####.
   * 6. Posts revenue fee to blood_bank_ledger.
   */
  public async issueComponent(issueData: {
    id: string;
    patient_name: string;
    hospital_name: string;
    component_id: string;
    crossmatch_compatible: boolean;
    transfusion_remarks?: string;
  }): Promise<any> {
    const component: any = this.componentRepo.findById(issueData.component_id);
    if (!component) throw new Error(`Component "${issueData.component_id}" not found`);

    if (component.status !== 'Available') {
      throw new NandiDiagnosticError({
        code: 'E_COMPONENT_NOT_AVAILABLE',
        category: 'BUSINESS_RULE',
        message: `Blood component "${component.component_no}" is not available for issue (current status: ${component.status})`,
        entity: 'BloodIssue',
        why: 'Only units with status "Available" can be issued to clinical patients.',
        suggestion: 'Verify the unit has passed laboratory screening tests.'
      });
    }

    const nowIso = new Date().toISOString();
    if (nowIso > component.expires_at) {
      throw new NandiDiagnosticError({
        code: 'E_COMPONENT_EXPIRED',
        category: 'BUSINESS_RULE',
        message: `Blood component "${component.component_no}" has expired on ${component.expires_at}`,
        entity: 'BloodIssue',
        why: 'Expired blood components cannot be transfused under drug & cosmetics regulations.',
        suggestion: 'Discard the unit and select a fresh available component.'
      });
    }

    if (!issueData.crossmatch_compatible) {
      throw new NandiDiagnosticError({
        code: 'E_CROSSMATCH_INCOMPATIBLE',
        category: 'BUSINESS_RULE',
        message: `Crossmatch failed for unit "${component.component_no}" and patient "${issueData.patient_name}"`,
        entity: 'BloodIssue',
        why: 'Incompatible blood units will cause hemolytic transfusion reactions.',
        suggestion: 'Perform crossmatching with a different compatible unit.'
      });
    }

    // Fixed-point decimal processing fee calculation
    const feeDecimal = NandiDecimal.from(component.processing_fee || 1450);
    const feeNumber = feeDecimal.toNumber();
    const issueNo = await DocumentSequenceEngine.next(this.adapter, 'ISS-.YYYY.-.#####');

    const issueDoc = {
      id: issueData.id,
      issue_no: issueNo,
      patient_name: issueData.patient_name,
      hospital_name: issueData.hospital_name,
      component_id: issueData.component_id,
      crossmatch_compatible: true,
      fee_charged: feeNumber,
      issued_at: nowIso,
      transfusion_remarks: issueData.transfusion_remarks || '',
      docstatus: 0
    };

    // Save and submit in transaction with ledger entry
    return this.adapter.transaction(async (tx) => {
      await this.issueRepo.save(issueDoc);
      this.issueRepo.submit(issueData.id);

      // Update unit status to Issued
      this.componentRepo.update(issueData.component_id, { status: 'Issued' });

      // Post to blood bank ledger
      tx.execute(
        `INSERT INTO blood_bank_ledger (id, voucher_no, voucher_type, component_no, blood_group, amount, entry_type, posted_at)
         VALUES (?, ?, 'BloodIssue', ?, ?, ?, 'CREDIT_REVENUE', ?)`,
        [
          `led_iss_${issueData.id}`,
          issueNo,
          component.component_no,
          component.blood_group,
          feeNumber,
          nowIso
        ]
      );

      return this.issueRepo.findById(issueData.id);
    });
  }

  /**
   * Cancels an issued blood voucher:
   * 1. docstatus 1 -> 2
   * 2. Posts financial reversal entry (debit/reversal) to blood_bank_ledger.
   * 3. Returns component status to "Quarantined".
   */
  public async cancelBloodIssue(issueId: string, reason: string): Promise<any> {
    const issue: any = this.issueRepo.findById(issueId);
    if (!issue) throw new Error(`BloodIssue "${issueId}" not found`);

    const component: any = this.componentRepo.findById(issue.component_id);

    return this.adapter.transaction(async (tx) => {
      this.issueRepo.cancel(issueId);

      // Revert component status
      if (component) {
        this.componentRepo.update(component.id, { status: 'Quarantined' });
      }

      // Reversal ledger entry with exact negative amount
      const reversalAmount = NandiDecimal.from(issue.fee_charged).mul(-1).toNumber();
      const nowIso = new Date().toISOString();

      tx.execute(
        `INSERT INTO blood_bank_ledger (id, voucher_no, voucher_type, component_no, blood_group, amount, entry_type, posted_at)
         VALUES (?, ?, 'BloodIssueReversal', ?, ?, ?, 'DEBIT_REVERSAL', ?)`,
        [
          `led_rev_${issueId}`,
          issue.issue_no,
          component ? component.component_no : 'UNKNOWN',
          component ? component.blood_group : 'UNKNOWN',
          reversalAmount,
          nowIso
        ]
      );

      return this.issueRepo.findById(issueId);
    });
  }
}
