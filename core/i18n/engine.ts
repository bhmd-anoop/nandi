export type TranslationDict = Record<string, string>;

export const DEFAULT_HINDI_TRANSLATIONS: TranslationDict = {
  // Actions
  'action.save': 'सहेजें',
  'action.cancel': 'रद्द करें',
  'action.delete': 'हटाएं',
  'action.edit': 'संपादित करें',
  'action.create': 'नया बनाएं',
  'action.export': 'निर्यात करें',
  'action.import': 'आयात करें',
  'action.search': 'खोजें',
  'action.filter': 'फ़िल्टर',
  'action.history': 'इतिहास',
  'action.restore': 'पुनर्स्थापित करें',

  // Workflow states
  'state.draft': 'प्रारूप',
  'state.pending': 'लंबित',
  'state.approved': 'स्वीकृत',
  'state.rejected': 'अस्वीकृत',
  'state.closed': 'समाप्त',
  'state.disbursed': 'संवितरित',

  // Common Entity Terms
  'entity.customer': 'ग्राहक',
  'entity.patient': 'मरीज़',
  'entity.doctor': 'चिकित्सक',
  'entity.donor': 'रक्तदाता',
  'entity.invoice': 'चालान',
  'entity.claim': 'दावा'
};

export const DEFAULT_ENGLISH_TRANSLATIONS: TranslationDict = {
  'action.save': 'Save',
  'action.cancel': 'Cancel',
  'action.delete': 'Delete',
  'action.edit': 'Edit',
  'action.create': 'Create New',
  'action.export': 'Export',
  'action.import': 'Import',
  'action.search': 'Search',
  'action.filter': 'Filter',
  'action.history': 'History',
  'action.restore': 'Restore',

  'state.draft': 'Draft',
  'state.pending': 'Pending',
  'state.approved': 'Approved',
  'state.rejected': 'Rejected',
  'state.closed': 'Closed',
  'state.disbursed': 'Disbursed',

  'entity.customer': 'Customer',
  'entity.patient': 'Patient',
  'entity.doctor': 'Doctor',
  'entity.donor': 'Donor',
  'entity.invoice': 'Invoice',
  'entity.claim': 'Claim'
};

const RTL_LOCALES = new Set(['ar', 'he', 'fa', 'ur']);

export class I18nEngine {
  private dictionaries = new Map<string, TranslationDict>();
  private defaultLocale: string;

  constructor(defaultLocale: string = 'en') {
    this.defaultLocale = defaultLocale;
    this.dictionaries.set('en', { ...DEFAULT_ENGLISH_TRANSLATIONS });
    this.dictionaries.set('hi', { ...DEFAULT_HINDI_TRANSLATIONS });
  }

  registerTranslations(locale: string, translations: TranslationDict): void {
    const existing = this.dictionaries.get(locale) || {};
    this.dictionaries.set(locale, { ...existing, ...translations });
  }

  t(key: string, locale: string = this.defaultLocale, params?: Record<string, any>): string {
    const dict = this.dictionaries.get(locale) || this.dictionaries.get(this.defaultLocale) || {};
    let text = dict[key] || key;

    if (params) {
      for (const [paramKey, paramVal] of Object.entries(params)) {
        text = text.replace(new RegExp(`{${paramKey}}`, 'g'), String(paramVal));
      }
    }

    return text;
  }

  getDictionary(locale: string): TranslationDict {
    return this.dictionaries.get(locale) || this.dictionaries.get(this.defaultLocale) || {};
  }

  isRTL(locale: string): boolean {
    const lang = locale.split(/[-_]/)[0].toLowerCase();
    return RTL_LOCALES.has(lang);
  }

  getDefaultLocale(): string {
    return this.defaultLocale;
  }
}
