import { CompiledEntity, QueryOptions } from '../schema/types.js';

export interface BulkSaveOptions {
  mode?: 'atomic' | 'collect-errors';
  onConflict?: 'update' | 'ignore';
  conflictKeys?: string[];
  batchSize?: number;
}

export interface BulkSaveResult {
  inserted: number;
  updated: number;
  errors: { index: number; error: string; code?: string }[];
}

/**
 * Universal Database Adapter contract.
 * Any storage engine (SQLite, PostgreSQL, MySQL) implements this interface.
 */
export interface IDatabaseAdapter {
  readonly dialect?: 'sqlite' | 'postgres' | 'mysql';
  syncTable(entity: CompiledEntity): void;
  findMany(entity: CompiledEntity, options?: QueryOptions): any[];
  stream(
    entity: CompiledEntity,
    options?: Omit<QueryOptions, 'offset'> & { chunkSize?: number }
  ): AsyncIterable<any[]>;
  bulkSave(
    entity: CompiledEntity,
    input: any | any[] | AsyncIterable<any>,
    options?: BulkSaveOptions
  ): Promise<BulkSaveResult>;
  softDelete(entity: CompiledEntity, id: string, userId?: string): boolean;
  restore(entity: CompiledEntity, id: string): boolean;
  hardDelete(entity: CompiledEntity, id: string): boolean;
  transaction<T>(callback: (tx: IDatabaseAdapter) => Promise<T>): Promise<T>;
  quoteIdentifier(identifier: string): string;
  query<T = any>(sql: string, params?: any[]): Promise<T[]> | T[];
  execute(sql: string, params?: any[]): Promise<any> | any;
  close?(): void | Promise<void>;
}
