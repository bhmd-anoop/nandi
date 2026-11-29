/**
 * NANDI Framework — Declarative Reporting Specification
 */

export type AggregateFunction = 'sum' | 'count' | 'avg' | 'min' | 'max';

export interface ReportMetric {
  field: string;
  aggregate: AggregateFunction;
  as: string;
  label?: string;
  format?: 'currency' | 'number' | 'percentage';
}

export interface ReportDimension {
  field: string;
  label?: string;
  date_trunc?: 'day' | 'week' | 'month' | 'year';
}

export interface ReportFilter {
  field: string;
  operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'between' | 'like';
  value: any;
}

export interface ReportSpec {
  name: string;
  label: string;
  module: string;
  entity: string; // Target entity or table
  dimensions?: ReportDimension[];
  metrics: ReportMetric[];
  filters?: ReportFilter[];
  sort?: { field: string; direction: 'ASC' | 'DESC' };
  limit?: number;
}

export interface ReportExecutionResult {
  report_name: string;
  columns: Array<{ key: string; label: string; format?: string }>;
  rows: Record<string, any>[];
  totals: Record<string, any>;
  total_records: number;
  executed_at: string;
}
