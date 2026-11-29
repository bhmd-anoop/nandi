import type { CompiledEntity } from '../schema/types.js';
import type { Repository } from '../repository/base.js';
import type { BulkSaveOptions, BulkSaveResult } from '../storage/adapter.js';
import { RbacEngine } from '../auth/rbac.js';

/**
 * Escapes a single CSV value according to RFC 4180
 */
export function escapeCsvValue(val: any): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Robust RFC 4180 CSV tokenizer/parser supporting quoted fields with commas and newlines
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let insideQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote: "" -> "
          currentField += '"';
          i++;
        } else {
          // Closing quote
          insideQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\r') {
        // Handle \r\n or standalone \r
        if (nextChar === '\n') {
          i++;
        }
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some(col => col.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else if (char === '\n') {
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some(col => col.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else {
        currentField += char;
      }
    }
  }

  // Final field and row if any
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some(col => col.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function parseCsv(csvText: string): { headers: string[]; rows: Record<string, any>[] } {
  const parsedRows = parseCsvRows(csvText);
  if (parsedRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = parsedRows[0].map(h => h.trim());
  const headers = rawHeaders.filter(h => h.length > 0);
  const rows: Record<string, any>[] = [];

  for (let r = 1; r < parsedRows.length; r++) {
    const rowValues = parsedRows[r];
    const rowObj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      const val = rowValues[c] !== undefined ? rowValues[c] : '';
      rowObj[colName] = val;
    }
    rows.push(rowObj);
  }

  return { headers, rows };
}

export function generateCsvTemplate(entity: CompiledEntity): string {
  const ignorable = new Set(['id', 'created_at', 'updated_at', '_lock_version', 'deleted_at', 'deleted_by']);
  const fields = entity.spec.fields.filter(f => !ignorable.has(f.key));

  const headers = fields.map(f => f.key);
  const sampleValues = fields.map(f => {
    switch (f.type) {
      case 'number':
      case 'currency':
        return '100';
      case 'decimal':
        return '99.95';
      case 'boolean':
        return 'true';
      case 'email':
        return 'sample@example.com';
      case 'phone':
        return '+1-555-0199';
      case 'date':
        return '2026-01-01';
      case 'datetime':
        return '2026-01-01T12:00:00Z';
      case 'select': {
        const firstOpt = f.options && f.options.length > 0 ? f.options[0] : null;
        if (!firstOpt) return 'Option1';
        return typeof firstOpt === 'object' && firstOpt !== null && 'value' in firstOpt ? (firstOpt as any).value : String(firstOpt);
      }
      default:
        return `Sample ${f.label || f.key}`;
    }
  });

  return [headers.map(escapeCsvValue).join(','), sampleValues.map(escapeCsvValue).join(',')].join('\n');
}

export function exportToCsv(records: any[], columns?: string[]): string {
  if (records.length === 0) {
    return columns ? columns.join(',') : '';
  }

  const cols = columns && columns.length > 0 ? columns : Object.keys(records[0]);
  const headerLine = cols.map(escapeCsvValue).join(',');

  const dataLines = records.map(record => {
    return cols.map(col => escapeCsvValue(record[col])).join(',');
  });

  return [headerLine, ...dataLines].join('\n');
}

export async function importFromCsv(
  repo: Repository,
  entity: CompiledEntity,
  csvText: string,
  options: BulkSaveOptions & { user?: any; tenantId?: string } = {}
): Promise<BulkSaveResult> {
  const { headers, rows } = parseCsv(csvText);

  if (rows.length === 0) {
    return { inserted: 0, updated: 0, errors: [] };
  }

  // Type-cast string values according to entity spec
  const typedRows = rows.map((rawRow, idx) => {
    const typed: Record<string, any> = {};

    for (const [key, val] of Object.entries(rawRow)) {
      if (val === '' || val === null || val === undefined) {
        continue;
      }

      const fieldType = entity.fieldTypeMap.get(key);
      if (!fieldType) {
        typed[key] = val;
        continue;
      }

      if (fieldType === 'number') {
        const parsed = Number(val);
        typed[key] = isNaN(parsed) ? val : parsed;
      } else if (fieldType === 'decimal' || fieldType === 'currency') {
        typed[key] = String(val);
      } else if (fieldType === 'boolean') {
        const lower = String(val).toLowerCase().trim();
        typed[key] = lower === 'true' || lower === '1' || lower === 'yes';
      } else if (
        fieldType === 'json' ||
        fieldType === 'sub_collection' ||
        fieldType === 'multi_select'
      ) {
        try {
          typed[key] = JSON.parse(val);
        } catch {
          typed[key] = val;
        }
      } else {
        typed[key] = val;
      }
    }

    const sanitized = options.user
      ? RbacEngine.sanitizePayload(entity, typed, options.user as any)
      : typed;

    if (options.tenantId) {
      sanitized.tenant_id = options.tenantId;
    }

    return sanitized;
  });

  return await repo.save(typedRows, options);
}
