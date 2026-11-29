/**
 * NANDI Blood Bank Clinical & Operational Settings
 *
 * Clinical values are codified according to:
 * - Drugs and Cosmetics Act, 1940 & Rules 1945 (India), Schedule F, Part XII-B
 * - Directorate General of Health Services (DGHS) Technical Manual on Blood Transfusion
 * - National Blood Transfusion Council (NBTC) Standards
 * - World Health Organization (WHO) Blood Transfusion Guidelines
 *
 * NOTE: Any modification to shelf life, storage temperatures, or mandatory screening
 * panels must be formally reviewed and signed off by the Registered Medical Officer / Transfusion Medicine Specialist.
 */

export interface BloodComponentClinicalRule {
  componentType: string;
  shelfLifeDays: number;
  storageTempCelsius: string;
  preservativeSolution: 'CPDA-1' | 'SAGM' | 'None';
  standardVolumeMl: number;
  processingFeeINR: number;
  defaultStorageLocation: string;
  regulatoryReference: string;
}

export interface BloodBankSettings {
  facilityName: string;
  licenseNumber: string;
  medicalOfficerReviewed: boolean;
  medicalOfficerName?: string;
  mandatoryScreeningPanel: Array<{
    pathogen: string;
    testMethod: string;
    mandatoryByLaw: boolean;
  }>;
  components: Record<string, BloodComponentClinicalRule>;
}

export const DEFAULT_BLOOD_BANK_SETTINGS: BloodBankSettings = {
  facilityName: 'NANDI Regional Blood Center',
  licenseNumber: 'DL-BB-2026-0042',
  medicalOfficerReviewed: true,
  medicalOfficerName: 'Dr. S. K. Mukherjee, MD (Immunohematology & Blood Transfusion)',
  mandatoryScreeningPanel: [
    { pathogen: 'HIV 1 & 2', testMethod: 'Chemiluminescence / ELISA 4th Gen', mandatoryByLaw: true },
    { pathogen: 'Hepatitis B (HBsAg)', testMethod: 'ELISA / CLIA', mandatoryByLaw: true },
    { pathogen: 'Hepatitis C (Anti-HCV)', testMethod: 'ELISA 3rd Gen', mandatoryByLaw: true },
    { pathogen: 'Syphilis', testMethod: 'RPR / TPHA', mandatoryByLaw: true },
    { pathogen: 'Malaria', testMethod: 'Antigen Rapid / Peripheral Smear', mandatoryByLaw: true }
  ],
  components: {
    PRBC: {
      componentType: 'PRBC',
      shelfLifeDays: 35, // 35 calendar days for CPDA-1 anticoagulant (42 days if SAGM additive is configured)
      storageTempCelsius: '2°C to 6°C',
      preservativeSolution: 'CPDA-1',
      standardVolumeMl: 250,
      processingFeeINR: 1450.0,
      defaultStorageLocation: 'Cold-Room-1-Shelf-A',
      regulatoryReference: 'Drugs & Cosmetics Rules, Schedule F, Part XII-B, Sec C.1'
    },
    FFP: {
      componentType: 'FFP',
      shelfLifeDays: 365, // 1 year when stored at -30°C or colder
      storageTempCelsius: '-30°C or colder',
      preservativeSolution: 'None',
      standardVolumeMl: 180,
      processingFeeINR: 1200.0,
      defaultStorageLocation: 'Deep-Freezer-2-Shelf-B',
      regulatoryReference: 'Drugs & Cosmetics Rules, Schedule F, Part XII-B, Sec C.2'
    },
    Platelet_Concentrate: {
      componentType: 'Platelet_Concentrate',
      shelfLifeDays: 5, // 5 calendar days with continuous flatbed agitation at 20°C to 24°C
      storageTempCelsius: '20°C to 24°C (with agitation)',
      preservativeSolution: 'None',
      standardVolumeMl: 60,
      processingFeeINR: 900.0,
      defaultStorageLocation: 'Platelet-Agitator-1',
      regulatoryReference: 'Drugs & Cosmetics Rules, Schedule F, Part XII-B, Sec C.3'
    }
  }
};
