import { z } from 'zod';

export type FieldType =
  | 'string'
  | 'text'
  | 'richtext'
  | 'number'
  | 'decimal'
  | 'currency'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'time'
  | 'email'
  | 'phone'
  | 'url'
  | 'select'
  | 'multi_select'
  | 'badge'
  | 'relation'
  | 'sub_collection'
  | 'file'
  | 'image'
  | 'color'
  | 'geo'
  | 'json'
  | 'vector'
  | 'uuid'
  | 'autoincrement';

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  unique?: boolean;
  default?: any;
  options?: string[];
  searchable?: boolean;
  show_if?: string;
  compute?: string;
  virtual?: boolean;
  renamed_from?: string;
  visible_to?: string[];
  editable_by?: string[];
  target_entity?: string;
  foreign_key?: string;
  dimensions?: number;
  precision?: number;
  scale?: number;
  min?: number;
  max?: number;
  custom?: boolean;
  allow_on_submit?: boolean;
  pii?: boolean;
  encrypted?: boolean;
  blind_index?: boolean;
  temporal_lookup?: {
    target: string;
    date_field: string;
    lookup_key: string;
    target_key: string;
  };
}

export interface EntitySpec {
  $schema?: string;
  schema_version?: number;
  entity: string;
  label: string;
  module: string;
  table_name: string;
  docstatus_enabled?: boolean;
  temporal?: boolean;
  version?: string;
  versions?: Record<string, Partial<EntitySpec>>;
  fields: FieldSpec[];
  settings?: {
    title_field?: string;
    sort_default?: { field: string; direction: 'asc' | 'desc' };
    allow_import?: boolean;
    allow_export?: boolean;
    track_changes?: boolean;
    soft_delete?: boolean;
    optimistic_locking?: boolean;
    id_strategy?: 'uuid' | 'autoincrement' | 'sequence' | 'manual';
    naming_series?: string;
    rls?: {
      owner_field?: string;
      bypass_roles?: string[];
    };
  };
  permissions?: {
    read?: string[];
    create?: string[];
    update?: string[];
    delete?: string[];
    submit?: string[];
    cancel?: string[];
    amend?: string[];
  };
  workflow?: WorkflowSpec;
}

export interface WorkflowTransition {
  action: string;
  label?: string;
  from: string | string[];
  to: string;
  roles?: string[];
  condition?: string;
  requires_comment?: boolean;
}

export interface WorkflowSpec {
  state_field: string;
  initial_state?: string;
  states?: string[];
  transitions: WorkflowTransition[];
}

export type QueryOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'like';

export interface FilterCondition {
  field: string;
  operator: QueryOperator;
  value: any;
}

export interface QueryOptions {
  filters?: FilterCondition[];
  search?: string;
  sort?: { field: string; direction: 'asc' | 'desc' }[];
  limit?: number;
  cursor?: { field: string; value: any; id: string };
  offset?: number;
  select?: string[];
  userRoles?: string[];
  unclampedLimit?: boolean;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
}

export interface CompiledEntity {
  spec: Readonly<EntitySpec>;
  tableName: string;
  fieldKeys: ReadonlySet<string>;
  fieldTypeMap: ReadonlyMap<string, FieldType>;
  searchableKeys: ReadonlySet<string>;
  allowOnSubmitKeys: ReadonlySet<string>;
  piiKeys: ReadonlySet<string>;
  encryptedKeys: ReadonlySet<string>;
  validator: z.ZodObject<any>;
  partialValidator: z.ZodObject<any>;
}
