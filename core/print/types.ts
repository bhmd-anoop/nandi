/**
 * NANDI Framework — Declarative Print Formats Specification
 */

export interface PrintFieldItem {
  key: string;
  label?: string;
  format?: 'string' | 'currency' | 'date' | 'datetime' | 'uppercase' | 'badge';
  prefix?: string;
  suffix?: string;
}

export interface PrintTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  format?: 'string' | 'currency' | 'number' | 'date';
  width?: string;
}

export interface PrintSection {
  title?: string;
  columns?: 1 | 2 | 3 | 4;
  fields?: PrintFieldItem[];
  table?: {
    key: string;
    columns: PrintTableColumn[];
    show_totals?: boolean;
    total_keys?: string[];
  };
  custom_html?: string;
}

export interface PrintFormatSpec {
  name: string;
  entity: string;
  title: string;
  orientation?: 'portrait' | 'landscape';
  page_size?: 'A4' | 'A5' | 'receipt' | 'label' | 'letter';
  header?: {
    logo_url?: string;
    organization_name?: string;
    subtitle?: string;
    show_doc_badge?: boolean;
  };
  sections: PrintSection[];
  footer?: {
    terms?: string;
    signatory_label?: string;
    show_timestamp?: boolean;
    watermark?: string;
  };
  custom_css?: string;
}
