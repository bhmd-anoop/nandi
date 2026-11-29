import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CompiledEntity, QueryOptions, FilterCondition } from '../schema/types.js';
import { validateQueryAgainstEntity } from '../schema/compiler.js';
import type { IDatabaseAdapter, BulkSaveOptions, BulkSaveResult } from './adapter.js';

export type { BulkSaveOptions, BulkSaveResult, IDatabaseAdapter };

export class SQLiteAdapter implements IDatabaseAdapter {
  public readonly dialect = 'sqlite' as const;
  private db: DatabaseSync;
  private txDepth = 0;
  private txMutex: Promise<void> = Promise.resolve();

  constructor(filename: string = ':memory:') {
    if (filename !== ':memory:') {
      const resolved = path.resolve(process.cwd(), filename);
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      this.db = new DatabaseSync(resolved);
    } else {
      this.db = new DatabaseSync(':memory:');
    }
    // Enable WAL mode for high concurrency
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
  }

  /**
   * Escape an identifier (table name or column name) safely
   * Strictly wraps in double quotes and escapes any internal quotes
   */
  public quoteIdentifier(identifier: string): string {
    return `"${identifier.replace(/"/g, '""')}"`;
  }

  /**
   * Auto-sync table schema based on CompiledEntity
   */
  public syncTable(entity: CompiledEntity): void {
    const table = this.quoteIdentifier(entity.tableName);
    const softDeleteEnabled = entity.spec.settings?.soft_delete !== false;

    const isAutoInc = entity.spec.settings?.id_strategy === 'autoincrement';
    const cols: string[] = [
      isAutoInc ? `${this.quoteIdentifier('id')} INTEGER PRIMARY KEY AUTOINCREMENT` : `${this.quoteIdentifier('id')} TEXT PRIMARY KEY`,
      `${this.quoteIdentifier('created_at')} TEXT`,
      `${this.quoteIdentifier('updated_at')} TEXT`
    ];

    if (softDeleteEnabled) {
      cols.push(`${this.quoteIdentifier('deleted_at')} TEXT`);
      cols.push(`${this.quoteIdentifier('deleted_by')} TEXT`);
    }

    const optimisticLocking = entity.spec.settings?.optimistic_locking !== false;
    if (optimisticLocking) {
      cols.push(`${this.quoteIdentifier('_lock_version')} INTEGER NOT NULL DEFAULT 1`);
    }

    if (entity.spec.docstatus_enabled) {
      cols.push(`${this.quoteIdentifier('docstatus')} INTEGER NOT NULL DEFAULT 0`);
      cols.push(`${this.quoteIdentifier('amended_from')} TEXT`);
    }

    if (entity.spec.temporal) {
      cols.push(`${this.quoteIdentifier('valid_from')} TEXT`);
      cols.push(`${this.quoteIdentifier('valid_to')} TEXT`);
    }

    const uniqueFieldsToPartialIndex: string[] = [];

    for (const field of entity.spec.fields) {
      if (field.key === 'id') continue;
      if (field.virtual) continue;
      let colType = 'TEXT';
      if (field.type === 'number' || field.type === 'autoincrement') colType = 'INTEGER';
      else if (field.type === 'currency' || field.type === 'decimal') colType = 'REAL';
      else if (field.type === 'boolean') colType = 'INTEGER';
      else if (field.type === 'uuid') colType = 'TEXT';

      const notNull = field.required ? ' NOT NULL' : '';

      if (field.unique) {
        if (softDeleteEnabled) {
          uniqueFieldsToPartialIndex.push(field.key);
        } else {
          cols.push(`${this.quoteIdentifier(field.key)} ${colType}${notNull} UNIQUE`);
          continue;
        }
      }

      cols.push(`${this.quoteIdentifier(field.key)} ${colType}${notNull}`);
    }

    const ddl = `CREATE TABLE IF NOT EXISTS ${table} (${cols.join(', ')});`;
    this.db.exec(ddl);

    // Create partial unique index (only active non-deleted rows must be unique)
    for (const key of uniqueFieldsToPartialIndex) {
      const idxName = this.quoteIdentifier(`idx_uniq_${entity.tableName}_${key}`);
      this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${idxName} ON ${table} (${this.quoteIdentifier(key)}) WHERE ${this.quoteIdentifier('deleted_at')} IS NULL;`);
    }

    // Create index on searchable fields and id
    for (const key of entity.searchableKeys) {
      const idxName = this.quoteIdentifier(`idx_${entity.tableName}_${key}`);
      this.db.exec(`CREATE INDEX IF NOT EXISTS ${idxName} ON ${table} (${this.quoteIdentifier(key)});`);
    }
  }

  /**
   * Query records with Keyset pagination, filtering, and whitelist protection
   */
  public findMany(entity: CompiledEntity, options: QueryOptions = {}): any[] {
    validateQueryAgainstEntity(entity, options);

    const table = this.quoteIdentifier(entity.tableName);
    const whereClauses: string[] = [];
    const params: any[] = [];

    // Apply Filter Conditions
    if (options.filters && options.filters.length > 0) {
      for (const f of options.filters) {
        const col = this.quoteIdentifier(f.field);
        const filterVal = typeof f.value === 'boolean' ? (f.value ? 1 : 0) : f.value;
        switch (f.operator) {
          case 'eq':
            whereClauses.push(`${col} = ?`);
            params.push(filterVal);
            break;
          case 'neq':
            whereClauses.push(`${col} != ?`);
            params.push(filterVal);
            break;
          case 'gt':
            whereClauses.push(`${col} > ?`);
            params.push(filterVal);
            break;
          case 'gte':
            whereClauses.push(`${col} >= ?`);
            params.push(filterVal);
            break;
          case 'lt':
            whereClauses.push(`${col} < ?`);
            params.push(filterVal);
            break;
          case 'lte':
            whereClauses.push(`${col} <= ?`);
            params.push(filterVal);
            break;
          case 'like':
            whereClauses.push(`${col} LIKE ?`);
            params.push(`%${filterVal}%`);
            break;
          case 'in':
            const placeholders = f.value.map(() => '?').join(', ');
            whereClauses.push(`${col} IN (${placeholders})`);
            params.push(...f.value.map((v: any) => (typeof v === 'boolean' ? (v ? 1 : 0) : v)));
            break;
        }
      }
    }

    // Keyset Seek Pagination
    if (options.cursor) {
      const cursorCol = this.quoteIdentifier(options.cursor.field || 'id');
      whereClauses.push(`${cursorCol} > ?`);
      params.push(options.cursor.value ?? options.cursor.id);
    }

    // Search filter across searchable fields
    if (options.search && entity.searchableKeys.size > 0) {
      const searchClauses: string[] = [];
      for (const sKey of entity.searchableKeys) {
        searchClauses.push(`${this.quoteIdentifier(sKey)} LIKE ?`);
        params.push(`%${options.search}%`);
      }
      whereClauses.push(`(${searchClauses.join(' OR ')})`);
    }

    // Soft Delete Filter: hide deleted records unless explicitly requested
    const softDeleteEnabled = entity.spec.settings?.soft_delete !== false;
    if (softDeleteEnabled) {
      if (options.onlyDeleted) {
        whereClauses.push(`${this.quoteIdentifier('deleted_at')} IS NOT NULL`);
      } else if (!options.includeDeleted) {
        whereClauses.push(`${this.quoteIdentifier('deleted_at')} IS NULL`);
      }
    }

    let sql = `SELECT * FROM ${table}`;
    if (whereClauses.length > 0) {
      sql += ` WHERE ${whereClauses.join(' AND ')}`;
    }

    // Sort
    if (options.sort && options.sort.length > 0) {
      const sortParts = options.sort.map(
        s => `${this.quoteIdentifier(s.field)} ${s.direction.toUpperCase()}`
      );
      sql += ` ORDER BY ${sortParts.join(', ')}`;
    } else {
      sql += ` ORDER BY ${this.quoteIdentifier('id')} ASC`;
    }

    const maxAllowed = options.unclampedLimit ? 100_000 : 100;
    const limit = Math.min(options.limit ?? 50, maxAllowed);
    sql += ` LIMIT ?`;
    params.push(limit);

    if (options.offset && !options.cursor) {
      sql += ` OFFSET ?`;
      params.push(options.offset);
    }

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as any[];
    return rows.map(r => this.deserializeRow(entity, r));
  }

  /**
   * Bulk Save supporting T | T[] | AsyncIterable<T>
   * Automatically chunks into batches under SQLite's parameter limit (32,766)
   */
  public async bulkSave(
    entity: CompiledEntity,
    input: any | any[] | AsyncIterable<any>,
    options: BulkSaveOptions = {}
  ): Promise<BulkSaveResult> {
    const table = this.quoteIdentifier(entity.tableName);
    const mode = options.mode || 'atomic';
    const onConflict = options.onConflict || 'update';
    const conflictKeys = options.conflictKeys || ['id'];

    const fieldKeys = Array.from(entity.fieldKeys);
    // SQLite parameter ceiling: 32,766. Safe chunk size = Math.floor(30000 / fieldCount)
    const maxSafeChunk = Math.max(1, Math.floor(30000 / Math.max(1, fieldKeys.length)));
    const batchSize = Math.min(options.batchSize || 1000, maxSafeChunk);

    let inserted = 0;
    let updated = 0;
    const errors: { index: number; error: string }[] = [];

    // Collect into batches of batchSize
    let currentBatch: any[] = [];
    let recordIndex = 0;

    const processBatch = (batch: any[]) => {
      if (batch.length === 0) return;

      if (mode === 'atomic') {
        const needsTx = this.txDepth === 0;
        if (needsTx) {
          this.db.exec('BEGIN TRANSACTION;');
        }
        try {
          this.executeBatchInsert(entity, table, fieldKeys, batch, onConflict, conflictKeys);
          if (needsTx) {
            this.db.exec('COMMIT;');
          }
          inserted += batch.length;
        } catch (err: any) {
          if (needsTx) {
            this.db.exec('ROLLBACK;');
          }
          throw new Error(`[BulkSave Atomic Failure] ${err.message}`);
        }
      } else {
        // Collect errors mode (per-record fallback on error)
        for (let i = 0; i < batch.length; i++) {
          try {
            this.executeBatchInsert(entity, table, fieldKeys, [batch[i]], onConflict, conflictKeys);
            inserted++;
          } catch (err: any) {
            errors.push({ index: recordIndex - batch.length + i, error: err.message });
          }
        }
      }
    };

    if (Symbol.asyncIterator in Object(input)) {
      for await (const record of input as AsyncIterable<any>) {
        currentBatch.push(record);
        recordIndex++;
        if (currentBatch.length >= batchSize) {
          processBatch(currentBatch);
          currentBatch = [];
        }
      }
    } else {
      const records = Array.isArray(input) ? input : [input];
      for (const record of records) {
        currentBatch.push(record);
        recordIndex++;
        if (currentBatch.length >= batchSize) {
          processBatch(currentBatch);
          currentBatch = [];
        }
      }
    }

    if (currentBatch.length > 0) {
      processBatch(currentBatch);
    }

    return { inserted, updated, errors };
  }

  private executeBatchInsert(
    entity: CompiledEntity,
    table: string,
    fieldKeys: string[],
    records: any[],
    onConflict: 'update' | 'ignore',
    conflictKeys: string[]
  ): void {
    const quotedCols = fieldKeys.map(k => this.quoteIdentifier(k)).join(', ');
    const rowPlaceholder = `(${fieldKeys.map(() => '?').join(', ')})`;
    const placeholders = records.map(() => rowPlaceholder).join(', ');

    const params: any[] = [];
    const now = new Date().toISOString();

    for (const r of records) {
      for (const k of fieldKeys) {
        let val = r[k];
        if (k === 'created_at' && !val) val = now;
        if (k === 'updated_at' && !val) val = now;
        if (k === '_lock_version' && (val === undefined || val === null)) val = 1;
        params.push(this.serializeSqliteValue(val));
      }
    }

    let sql = `INSERT INTO ${table} (${quotedCols}) VALUES ${placeholders}`;

    if (onConflict === 'ignore') {
      sql += ` ON CONFLICT (${conflictKeys.map(k => this.quoteIdentifier(k)).join(', ')}) DO NOTHING`;
    } else if (onConflict === 'update') {
      const updateClauses = fieldKeys
        .filter(k => !conflictKeys.includes(k) && k !== 'created_at')
        .map(k => `${this.quoteIdentifier(k)} = excluded.${this.quoteIdentifier(k)}`);

      if (updateClauses.length > 0) {
        sql += ` ON CONFLICT (${conflictKeys.map(k => this.quoteIdentifier(k)).join(', ')}) DO UPDATE SET ${updateClauses.join(', ')}`;
      }
    }

    const stmt = this.db.prepare(sql);
    stmt.run(...params);
  }

  /**
   * Async Cursor Streaming (.stream())
   * Streams records in bounded batches using keyset pagination
   * Ensures constant memory ceiling (< 50MB) even with millions of rows
   */
  public async *stream(
    entity: CompiledEntity,
    options: Omit<QueryOptions, 'offset'> & { chunkSize?: number } = {}
  ): AsyncIterable<any[]> {
    const chunkSize = options.chunkSize || 1000;
    let lastId: string | null = null;
    let hasMore = true;

    while (hasMore) {
      const currentOpts: QueryOptions = {
        ...options,
        limit: chunkSize,
        unclampedLimit: true,
        sort: [{ field: 'id', direction: 'asc' }]
      };

      if (lastId !== null) {
        currentOpts.cursor = { field: 'id', value: lastId, id: lastId };
      }

      const batch = this.findMany(entity, currentOpts);

      if (batch.length === 0) {
        hasMore = false;
        break;
      }

      yield batch;

      lastId = batch[batch.length - 1].id;
      if (batch.length < chunkSize) {
        hasMore = false;
      }
    }
  }

  /**
   * Soft-delete a record (sets deleted_at timestamp and deleted_by)
   */
  public softDelete(entity: CompiledEntity, id: string, userId?: string): boolean {
    const table = this.quoteIdentifier(entity.tableName);
    const now = new Date().toISOString();
    const sql = `UPDATE ${table} SET ${this.quoteIdentifier('deleted_at')} = ?, ${this.quoteIdentifier('deleted_by')} = ? WHERE ${this.quoteIdentifier('id')} = ? AND ${this.quoteIdentifier('deleted_at')} IS NULL;`;
    const stmt = this.db.prepare(sql);
    const res = stmt.run(now, userId || null, id) as any;
    return res.changes > 0;
  }

  /**
   * Restore a soft-deleted record from the Recycle Bin
   */
  public restore(entity: CompiledEntity, id: string): boolean {
    const table = this.quoteIdentifier(entity.tableName);
    const sql = `UPDATE ${table} SET ${this.quoteIdentifier('deleted_at')} = NULL, ${this.quoteIdentifier('deleted_by')} = NULL WHERE ${this.quoteIdentifier('id')} = ?;`;
    const stmt = this.db.prepare(sql);
    const res = stmt.run(id) as any;
    return res.changes > 0;
  }

  /**
   * Hard-delete a record permanently from the database (Purge)
   */
  public hardDelete(entity: CompiledEntity, id: string): boolean {
    const table = this.quoteIdentifier(entity.tableName);
    const sql = `DELETE FROM ${table} WHERE ${this.quoteIdentifier('id')} = ?;`;
    const stmt = this.db.prepare(sql);
    const res = stmt.run(id) as any;
    return res.changes > 0;
  }

  /**
   * Compare-and-Swap optimistic lock update
   * Returns true if updated, false if concurrency conflict occurred
   */
  public updateWithLock(
    entity: CompiledEntity,
    id: string,
    updates: Record<string, any>,
    expectedLockVersion: number
  ): boolean {
    const table = this.quoteIdentifier(entity.tableName);
    const validKeys = Object.keys(updates).filter(
      k => entity.fieldKeys.has(k) && k !== 'id' && k !== 'created_at' && k !== '_lock_version'
    );

    const setClauses = validKeys.map(k => `${this.quoteIdentifier(k)} = ?`);
    setClauses.push(`${this.quoteIdentifier('_lock_version')} = ${this.quoteIdentifier('_lock_version')} + 1`);
    setClauses.push(`${this.quoteIdentifier('updated_at')} = ?`);

    const params: any[] = validKeys.map(k => this.serializeSqliteValue(updates[k]));
    params.push(new Date().toISOString());
    params.push(id);
    params.push(expectedLockVersion);

    const sql = `UPDATE ${table} SET ${setClauses.join(', ')} WHERE ${this.quoteIdentifier('id')} = ? AND ${this.quoteIdentifier('_lock_version')} = ?;`;
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params) as any;
    return res.changes > 0;
  }

  private serializeSqliteValue(val: any): any {
    if (val === undefined || val === null) return null;
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (typeof val === 'object' && !(val instanceof Uint8Array)) {
      return JSON.stringify(val);
    }
    return val;
  }

  private deserializeRow(entity: CompiledEntity, row: any): any {
    if (!row) return row;
    const deserialized = { ...row };
    for (const [key, type] of entity.fieldTypeMap.entries()) {
      if (deserialized[key] === null || deserialized[key] === undefined) continue;
      if (type === 'boolean') {
        deserialized[key] = deserialized[key] === 1 || deserialized[key] === true;
      } else if (
        type === 'json' ||
        type === 'sub_collection' ||
        type === 'multi_select' ||
        type === 'file' ||
        type === 'image' ||
        type === 'geo' ||
        type === 'vector'
      ) {
        if (typeof deserialized[key] === 'string') {
          try {
            deserialized[key] = JSON.parse(deserialized[key]);
          } catch {}
        }
      }
    }
    return deserialized;
  }

  /**
   * Atomic Multi-Entity Transaction with nested SAVEPOINT support
   */
  public async transaction<T>(callback: (tx: IDatabaseAdapter) => Promise<T>): Promise<T> {
    if (this.txDepth > 0) {
      return this.runTransaction(callback);
    }

    let releaseMutex: () => void;
    const nextInQueue = new Promise<void>((resolve) => {
      releaseMutex = resolve;
    });

    const previousLock = this.txMutex;
    this.txMutex = nextInQueue;

    await previousLock;
    try {
      return await this.runTransaction(callback);
    } finally {
      releaseMutex!();
    }
  }

  private async runTransaction<T>(callback: (tx: IDatabaseAdapter) => Promise<T>): Promise<T> {
    const isTopLevel = this.txDepth === 0;
    const spName = `nandi_sp_${this.txDepth}`;

    if (isTopLevel) {
      this.db.exec('BEGIN IMMEDIATE;');
    } else {
      this.db.exec(`SAVEPOINT ${spName};`);
    }

    this.txDepth++;

    try {
      const result = await callback(this);
      if (isTopLevel) {
        this.db.exec('COMMIT;');
      } else {
        this.db.exec(`RELEASE SAVEPOINT ${spName};`);
      }
      this.txDepth--;
      return result;
    } catch (err) {
      if (isTopLevel) {
        this.db.exec('ROLLBACK;');
      } else {
        this.db.exec(`ROLLBACK TO SAVEPOINT ${spName};`);
      }
      this.txDepth--;
      throw err;
    }
  }

  public getRawDb(): DatabaseSync {
    return this.db;
  }

  public query<T = any>(sql: string, params: any[] = []): T[] {
    const serializedParams = params.map(p => this.serializeSqliteValue(p));
    const stmt = this.db.prepare(sql);
    return stmt.all(...serializedParams) as T[];
  }

  public execute(sql: string, params: any[] = []): void {
    const serializedParams = params.map(p => this.serializeSqliteValue(p));
    if (params.length > 0) {
      const stmt = this.db.prepare(sql);
      stmt.run(...serializedParams);
    } else {
      this.db.exec(sql);
    }
  }

  public close(): void {
    this.db.close();
  }
}
