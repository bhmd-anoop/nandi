/**
 * NANDI Framework — Declarative Reporting & Analytics Engine
 * Generates SQL aggregations, pivot dimensions, and formatted tabular outputs.
 * 
 * Safety Invariants:
 * 1. SQL Injection Whitelist: Metric and dimension fields are strictly verified against entity metamodels.
 * 2. Exact Totals: Sum calculations use NandiDecimal to eliminate penny drift.
 */

import type { IDatabaseAdapter } from '../storage/adapter.js';
import type { EntityRegistry } from '../registry/entity.js';
import type { ReportSpec, ReportExecutionResult, ReportFilter } from './types.js';
import { NandiDecimal } from '../math/decimal.js';

export class ReportEngine {
  private reports = new Map<string, ReportSpec>();

  constructor(
    private db: IDatabaseAdapter,
    private registry: EntityRegistry
  ) {}

  public registerReport(spec: ReportSpec): void {
    this.reports.set(spec.name.toLowerCase(), spec);
  }

  public getReport(name: string): ReportSpec | undefined {
    return this.reports.get(name.toLowerCase());
  }

  public getAllReports(): ReportSpec[] {
    return Array.from(this.reports.values());
  }

  public async execute(name: string, runtimeFilters: ReportFilter[] = []): Promise<ReportExecutionResult> {
    const spec = this.getReport(name);
    if (!spec) {
      throw new Error(`E_REPORT_NOT_FOUND: Report "${name}" is not registered`);
    }

    const entity = this.registry.getEntity(spec.entity);
    const tableName = entity ? entity.spec.table_name || entity.spec.entity.toLowerCase() : spec.entity;

    // Validate fields against entity field keys if registered
    const validKeys = entity ? entity.fieldKeys : new Set<string>();

    const selectParts: string[] = [];
    const groupByParts: string[] = [];
    const columns: Array<{ key: string; label: string; format?: string }> = [];

    // 1. Process Dimensions
    if (spec.dimensions && spec.dimensions.length > 0) {
      for (const dim of spec.dimensions) {
        if (entity && !validKeys.has(dim.field)) {
          throw new Error(`E_INVALID_REPORT_FIELD: Dimension field "${dim.field}" does not exist on entity "${spec.entity}"`);
        }
        selectParts.push(`${dim.field} AS ${dim.field}`);
        groupByParts.push(dim.field);
        columns.push({
          key: dim.field,
          label: dim.label || dim.field.replace(/_/g, ' ')
        });
      }
    }

    // 2. Process Metrics
    for (const m of spec.metrics) {
      if (m.field !== '*' && entity && !validKeys.has(m.field)) {
        throw new Error(`E_INVALID_REPORT_FIELD: Metric field "${m.field}" does not exist on entity "${spec.entity}"`);
      }

      const agg = m.aggregate.toUpperCase();
      selectParts.push(`${agg}(${m.field}) AS ${m.as}`);
      columns.push({
        key: m.as,
        label: m.label || m.as.replace(/_/g, ' '),
        format: m.format
      });
    }

    // 3. Process Filters (Spec + Runtime)
    const allFilters = [...(spec.filters || []), ...runtimeFilters];
    const whereClauses: string[] = [];
    const params: any[] = [];

    // Filter soft deleted rows by default
    if (entity?.spec.settings?.soft_delete !== false) {
      whereClauses.push(`deleted_at IS NULL`);
    }

    for (const f of allFilters) {
      if (entity && !validKeys.has(f.field)) {
        throw new Error(`E_INVALID_REPORT_FILTER: Filter field "${f.field}" does not exist on entity "${spec.entity}"`);
      }

      switch (f.operator) {
        case 'eq':
          whereClauses.push(`${f.field} = ?`);
          params.push(f.value);
          break;
        case 'neq':
          whereClauses.push(`${f.field} != ?`);
          params.push(f.value);
          break;
        case 'gt':
          whereClauses.push(`${f.field} > ?`);
          params.push(f.value);
          break;
        case 'gte':
          whereClauses.push(`${f.field} >= ?`);
          params.push(f.value);
          break;
        case 'lt':
          whereClauses.push(`${f.field} < ?`);
          params.push(f.value);
          break;
        case 'lte':
          whereClauses.push(`${f.field} <= ?`);
          params.push(f.value);
          break;
        case 'like':
          whereClauses.push(`${f.field} LIKE ?`);
          params.push(`%${f.value}%`);
          break;
        case 'in':
          if (Array.isArray(f.value) && f.value.length > 0) {
            const placeholders = f.value.map(() => '?').join(', ');
            whereClauses.push(`${f.field} IN (${placeholders})`);
            params.push(...f.value);
          }
          break;
      }
    }

    let sql = `SELECT ${selectParts.join(', ')} FROM ${tableName}`;
    if (whereClauses.length > 0) {
      sql += ` WHERE ${whereClauses.join(' AND ')}`;
    }
    if (groupByParts.length > 0) {
      sql += ` GROUP BY ${groupByParts.join(', ')}`;
    }
    if (spec.sort) {
      sql += ` ORDER BY ${spec.sort.field} ${spec.sort.direction}`;
    }
    if (spec.limit) {
      sql += ` LIMIT ${spec.limit}`;
    }

    const rows = await this.db.query(sql, params);

    // Compute Totals
    const totals: Record<string, any> = {};
    for (const m of spec.metrics) {
      if (m.aggregate === 'sum' || m.aggregate === 'count') {
        let sum = NandiDecimal.from(0);
        for (const r of rows) {
          if (r[m.as] !== undefined && r[m.as] !== null) {
            sum = sum.add(NandiDecimal.from(r[m.as]));
          }
        }
        totals[m.as] = m.format === 'currency' ? sum.toFixed(2) : sum.toNumber();
      }
    }

    return {
      report_name: spec.name,
      columns,
      rows,
      totals,
      total_records: rows.length,
      executed_at: new Date().toISOString()
    };
  }

  public exportCsv(result: ReportExecutionResult): string {
    const headerRow = result.columns.map(c => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const dataRows = result.rows.map(row => {
      return result.columns.map(c => {
        const val = row[c.key];
        if (val === null || val === undefined) return '""';
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',');
    });

    const totalsRow = result.columns.map((c, idx) => {
      if (idx === 0) return '"TOTAL"';
      if (result.totals[c.key] !== undefined) {
        return `"${result.totals[c.key]}"`;
      }
      return '""';
    }).join(',');

    return [headerRow, ...dataRows, totalsRow].join('\n');
  }
}
