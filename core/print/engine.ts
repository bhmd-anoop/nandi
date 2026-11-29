/**
 * NANDI Framework — Print Format Rendering Engine
 * Transforms any entity record into clean, print-ready HTML/CSS.
 */

import type { PrintFormatSpec, PrintSection, PrintFieldItem } from './types.js';
import { NandiDecimal } from '../math/decimal.js';

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatValue(value: any, format?: string): string {
  if (value === null || value === undefined) return '—';

  switch (format) {
    case 'currency':
      try {
        const d = NandiDecimal.from(value);
        return `₹${d.toFixed(2)}`;
      } catch {
        return `₹${escapeHtml(value)}`;
      }
    case 'date':
      if (typeof value === 'string' && value.length >= 10) {
        return value.slice(0, 10);
      }
      return String(value);
    case 'uppercase':
      return String(value).toUpperCase();
    case 'badge':
      return `<span class="print-badge">${escapeHtml(value)}</span>`;
    default:
      return escapeHtml(value);
  }
}

export class PrintEngine {
  private formats = new Map<string, PrintFormatSpec>();

  public registerFormat(spec: PrintFormatSpec): void {
    const key = `${spec.entity.toLowerCase()}:${spec.name.toLowerCase()}`;
    this.formats.set(key, spec);
  }

  public getFormat(entity: string, name: string): PrintFormatSpec | undefined {
    return this.formats.get(`${entity.toLowerCase()}:${name.toLowerCase()}`);
  }

  public render(spec: PrintFormatSpec, document: any): string {
    const orgName = spec.header?.organization_name || 'NANDI Enterprise';
    const subtitle = spec.header?.subtitle || '';
    const docId = document.name || document.id || document.voucher_no || '';
    const docstatus = document.docstatus;
    let statusBadge = '';
    if (docstatus === 1) {
      statusBadge = '<span class="status-pill submitted">SUBMITTED</span>';
    } else if (docstatus === 2) {
      statusBadge = '<span class="status-pill cancelled">CANCELLED</span>';
    } else if (docstatus === 0) {
      statusBadge = '<span class="status-pill draft">DRAFT</span>';
    }

    const sectionsHtml = spec.sections.map(sec => this.renderSection(sec, document)).join('\n');

    const pageSize = spec.page_size || 'A4';
    const orientation = spec.orientation || 'portrait';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(spec.title)} — ${escapeHtml(docId)}</title>
  <style>
    @page {
      size: ${pageSize} ${orientation};
      margin: 15mm;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1e293b;
      background: #fff;
      font-size: 13px;
      line-height: 1.5;
      padding: 20px;
    }
    .print-container { max-width: 800px; margin: 0 auto; }
    .print-header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
    .org-title { font-size: 20px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px; }
    .org-sub { font-size: 12px; color: #64748b; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 16px; font-weight: 700; color: #1e293b; }
    .doc-number { font-size: 14px; font-weight: 600; color: #3b82f6; font-family: monospace; }
    .status-pill { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 4px; text-transform: uppercase; margin-top: 4px; }
    .status-pill.submitted { background: #dcfce7; color: #15803d; }
    .status-pill.draft { background: #f1f5f9; color: #64748b; }
    .status-pill.cancelled { background: #fee2e2; color: #b91c1c; }

    .print-section { margin-bottom: 20px; }
    .section-title { font-size: 13px; font-weight: 700; text-transform: uppercase; color: #475569; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 10px; }
    .fields-grid { display: grid; gap: 10px; }
    .grid-col-1 { grid-template-columns: 1fr; }
    .grid-col-2 { grid-template-columns: 1fr 1fr; }
    .grid-col-3 { grid-template-columns: 1fr 1fr 1fr; }
    .grid-col-4 { grid-template-columns: 1fr 1fr 1fr 1fr; }

    .field-item { display: flex; flex-direction: column; }
    .field-label { font-size: 11px; font-weight: 600; text-transform: uppercase; color: #64748b; }
    .field-value { font-size: 13px; font-weight: 500; color: #0f172a; margin-top: 1px; }

    table.print-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    table.print-table th { background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 10px; font-size: 11px; text-transform: uppercase; color: #475569; font-weight: 700; }
    table.print-table td { border: 1px solid #e2e8f0; padding: 8px 10px; font-size: 12px; }
    table.print-table tr.total-row td { font-weight: 700; background: #f8fafc; border-top: 2px solid #cbd5e1; }

    .print-footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; }
    .footer-terms { font-size: 11px; color: #64748b; max-width: 60%; }
    .signatory-box { text-align: center; width: 180px; }
    .sign-line { border-bottom: 1px solid #0f172a; height: 50px; margin-bottom: 6px; }
    .sign-label { font-size: 11px; font-weight: 600; color: #475569; text-transform: uppercase; }

    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
    ${spec.custom_css || ''}
  </style>
</head>
<body>
  <div class="print-container">
    <div class="print-header">
      <div>
        <div class="org-title">${escapeHtml(orgName)}</div>
        ${subtitle ? `<div class="org-sub">${escapeHtml(subtitle)}</div>` : ''}
      </div>
      <div class="doc-meta">
        <div class="doc-title">${escapeHtml(spec.title)}</div>
        <div class="doc-number">${escapeHtml(docId)}</div>
        ${statusBadge}
      </div>
    </div>

    ${sectionsHtml}

    <div class="print-footer">
      <div class="footer-terms">
        ${spec.footer?.terms ? escapeHtml(spec.footer.terms) : ''}
        ${spec.footer?.show_timestamp ? `<div style="font-size: 10px; color: #94a3b8; margin-top: 4px;">Generated on: ${new Date().toISOString()}</div>` : ''}
      </div>
      <div class="signatory-box">
        <div class="sign-line"></div>
        <div class="sign-label">${escapeHtml(spec.footer?.signatory_label || 'Authorized Signatory')}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  private renderSection(sec: PrintSection, document: any): string {
    let content = '';

    if (sec.fields && sec.fields.length > 0) {
      const cols = sec.columns || 2;
      const fieldItems = sec.fields.map(f => {
        const val = document[f.key];
        const label = f.label || f.key.replace(/_/g, ' ');
        const formatted = formatValue(val, f.format);
        const prefix = f.prefix || '';
        const suffix = f.suffix || '';
        return `
          <div class="field-item">
            <span class="field-label">${escapeHtml(label)}</span>
            <span class="field-value">${prefix}${formatted}${suffix}</span>
          </div>
        `;
      }).join('\n');

      content += `<div class="fields-grid grid-col-${cols}">${fieldItems}</div>`;
    }

    if (sec.table) {
      const rows = Array.isArray(document[sec.table.key]) ? document[sec.table.key] : [];
      const headers = sec.table.columns.map(c => `
        <th style="text-align: ${c.align || 'left'}; ${c.width ? `width: ${c.width};` : ''}">
          ${escapeHtml(c.label)}
        </th>
      `).join('\n');

      const bodyRows = rows.map((r: any) => {
        const cells = sec.table!.columns.map(c => {
          const val = r[c.key];
          const formatted = formatValue(val, c.format);
          return `<td style="text-align: ${c.align || 'left'};">${formatted}</td>`;
        }).join('\n');
        return `<tr>${cells}</tr>`;
      }).join('\n');

      let totalsRow = '';
      if (sec.table.show_totals && sec.table.total_keys && sec.table.total_keys.length > 0) {
        const totals: Record<string, NandiDecimal> = {};
        for (const k of sec.table.total_keys) {
          totals[k] = NandiDecimal.from(0);
        }
        for (const r of rows) {
          for (const k of sec.table.total_keys) {
            if (r[k] !== undefined && r[k] !== null) {
              totals[k] = totals[k].add(NandiDecimal.from(r[k]));
            }
          }
        }
        const totalCells = sec.table.columns.map((c, idx) => {
          if (idx === 0) return `<td><strong>Total</strong></td>`;
          if (sec.table!.total_keys!.includes(c.key)) {
            return `<td style="text-align: ${c.align || 'left'};"><strong>₹${totals[c.key].toFixed(2)}</strong></td>`;
          }
          return `<td></td>`;
        }).join('\n');
        totalsRow = `<tr class="total-row">${totalCells}</tr>`;
      }

      content += `
        <table class="print-table">
          <thead><tr>${headers}</tr></thead>
          <tbody>
            ${bodyRows}
            ${totalsRow}
          </tbody>
        </table>
      `;
    }

    if (sec.custom_html) {
      content += sec.custom_html;
    }

    return `
      <div class="print-section">
        ${sec.title ? `<div class="section-title">${escapeHtml(sec.title)}</div>` : ''}
        ${content}
      </div>
    `;
  }
}
