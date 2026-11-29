import { CompiledEntity, QueryOptions } from '../schema/types.js';
import { validateQueryAgainstEntity } from '../schema/compiler.js';
import { IDatabaseAdapter, BulkSaveOptions, BulkSaveResult } from './adapter.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

/**
 * PostgreSQL Storage Adapter.
 * Uses dynamic import of 'pg' to prevent bloat when running in SQLite-only mode.
 */
export class PostgresAdapter implements IDatabaseAdapter {
  public readonly dialect = 'postgres' as const;
  private pool: any;
  private txDepth = 0;
  private client: any = null; // Bound client during active transactions

  constructor(private connectionString: string) {}

  private async getPool(): Promise<any> {
    if (!this.pool) {
      let pg: any;
      try {
        pg = await import('pg');
      } catch (err: any) {
        if (err.code === 'ERR_MODULE_NOT_FOUND' || err.message?.includes('pg')) {
          throw new NandiDiagnosticError({
            code: 'E_STORAGE_MISSING_DRIVER',
            category: 'CONFIG',
            message: 'PostgreSQL driver "pg" is not installed',
            why: 'The database URL specifies PostgreSQL, but the required "pg" package was not found.',
            suggestion: 'Install the PostgreSQL driver by running: npm install pg @types/pg'
          });
        }
        throw err;
      }
      const Pool = (pg.default ? pg.default.Pool : (pg as any).Pool) || pg.Pool;
      this.pool = new Pool({ connectionString: this.connectionString });
    }
    return this.pool;
  }

  public quoteIdentifier(identifier: string): string {
    return `"${identifier.replace(/"/g, '""')}"`;
  }

  public async syncTable(entity: CompiledEntity): Promise<void> {
    const pool = await this.getPool();
    const table = this.quoteIdentifier(entity.tableName);
    const softDeleteEnabled = entity.spec.settings?.soft_delete !== false;
    const optimisticLocking = entity.spec.settings?.optimistic_locking !== false;

    const cols: string[] = [
      `${this.quoteIdentifier('id')} TEXT PRIMARY KEY`,
      `${this.quoteIdentifier('created_at')} TIMESTAMPTZ`,
      `${this.quoteIdentifier('updated_at')} TIMESTAMPTZ`
    ];

    if (softDeleteEnabled) {
      cols.push(`${this.quoteIdentifier('deleted_at')} TIMESTAMPTZ`);
      cols.push(`${this.quoteIdentifier('deleted_by')} TEXT`);
    }

    if (optimisticLocking) {
      cols.push(`${this.quoteIdentifier('_lock_version')} INTEGER NOT NULL DEFAULT 1`);
    }

    const uniqueFieldsToPartialIndex: string[] = [];

    for (const field of entity.spec.fields) {
      if (field.key === 'id') continue;
      if (field.virtual) continue;
      let colType = 'TEXT';
      if (field.type === 'number') colType = 'INTEGER';
      else if (field.type === 'currency' || field.type === 'decimal') colType = 'NUMERIC(18, 4)';
      else if (field.type === 'boolean') colType = 'BOOLEAN';
      else if (field.type === 'json') colType = 'JSONB';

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
    await pool.query(ddl);

    // Create partial unique indexes (active non-deleted rows only)
    for (const key of uniqueFieldsToPartialIndex) {
      const idxName = this.quoteIdentifier(`idx_uniq_${entity.tableName}_${key}`);
      await pool.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS ${idxName} ON ${table} (${this.quoteIdentifier(key)}) WHERE ${this.quoteIdentifier('deleted_at')} IS NULL;`
      );
    }

    // Create indexes for searchable fields
    for (const key of entity.searchableKeys) {
      const idxName = this.quoteIdentifier(`idx_${entity.tableName}_${key}`);
      await pool.query(
        `CREATE INDEX IF NOT EXISTS ${idxName} ON ${table} (${this.quoteIdentifier(key)});`
      );
    }
  }

  public async findManyAsync(entity: CompiledEntity, options: QueryOptions = {}): Promise<any[]> {
    validateQueryAgainstEntity(entity, options);
    const pool = this.client || (await this.getPool());
    const table = this.quoteIdentifier(entity.tableName);

    const whereClauses: string[] = [];
    const params: any[] = [];
    let pIdx = 1;

    // Filters
    if (options.filters && options.filters.length > 0) {
      for (const f of options.filters) {
        const col = this.quoteIdentifier(f.field);
        switch (f.operator) {
          case 'eq':
            whereClauses.push(`${col} = $${pIdx++}`);
            params.push(f.value);
            break;
          case 'neq':
            whereClauses.push(`${col} != $${pIdx++}`);
            params.push(f.value);
            break;
          case 'gt':
            whereClauses.push(`${col} > $${pIdx++}`);
            params.push(f.value);
            break;
          case 'gte':
            whereClauses.push(`${col} >= $${pIdx++}`);
            params.push(f.value);
            break;
          case 'lt':
            whereClauses.push(`${col} < $${pIdx++}`);
            params.push(f.value);
            break;
          case 'lte':
            whereClauses.push(`${col} <= $${pIdx++}`);
            params.push(f.value);
            break;
          case 'like':
            whereClauses.push(`${col} ILIKE $${pIdx++}`);
            params.push(`%${f.value}%`);
            break;
          case 'in':
            const placeholders = f.value.map(() => `$${pIdx++}`).join(', ');
            whereClauses.push(`${col} IN (${placeholders})`);
            params.push(...f.value);
            break;
        }
      }
    }

    // Keyset Seek Pagination
    if (options.cursor) {
      const cursorCol = this.quoteIdentifier(options.cursor.field || 'id');
      whereClauses.push(`${cursorCol} > $${pIdx++}`);
      params.push(options.cursor.value ?? options.cursor.id);
    }

    // Soft Delete Filter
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

    if (options.sort && options.sort.length > 0) {
      const sortParts = options.sort.map(s => `${this.quoteIdentifier(s.field)} ${s.direction.toUpperCase()}`);
      sql += ` ORDER BY ${sortParts.join(', ')}`;
    } else {
      sql += ` ORDER BY ${this.quoteIdentifier('id')} ASC`;
    }

    const maxAllowed = options.unclampedLimit ? 100_000 : 100;
    const limit = Math.min(options.limit ?? 50, maxAllowed);
    sql += ` LIMIT $${pIdx++}`;
    params.push(limit);

    if (options.offset && !options.cursor) {
      sql += ` OFFSET $${pIdx++}`;
      params.push(options.offset);
    }

    const res = await pool.query(sql, params);
    return res.rows;
  }

  public findMany(entity: CompiledEntity, options: QueryOptions = {}): any[] {
    throw new Error('PostgreSQL requires async queries. Use repo.findManyAsync() or .stream().');
  }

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

      const batch = await this.findManyAsync(entity, currentOpts);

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

  public async bulkSave(
    entity: CompiledEntity,
    input: any | any[] | AsyncIterable<any>,
    options: BulkSaveOptions = {}
  ): Promise<BulkSaveResult> {
    const pool = this.client || (await this.getPool());
    const table = this.quoteIdentifier(entity.tableName);
    const mode = options.mode || 'atomic';
    const onConflict = options.onConflict || 'update';
    const conflictKeys = options.conflictKeys || ['id'];

    const fieldKeys = ['id', 'created_at', 'updated_at'];
    if (entity.spec.settings?.soft_delete !== false) {
      fieldKeys.push('deleted_at', 'deleted_by');
    }
    if (entity.spec.settings?.optimistic_locking !== false) {
      fieldKeys.push('_lock_version');
    }
    for (const f of entity.spec.fields) {
      if (!fieldKeys.includes(f.key)) fieldKeys.push(f.key);
    }

    let inserted = 0;
    let updated = 0;
    const errors: { index: number; error: string }[] = [];

    const records = Array.isArray(input) ? input : [input];
    const now = new Date().toISOString();

    for (const r of records) {
      const rowParams: any[] = [];
      let pIdx = 1;

      for (const k of fieldKeys) {
        let val = r[k];
        if (k === 'created_at' && !val) val = now;
        if (k === 'updated_at' && !val) val = now;
        if (k === '_lock_version' && (val === undefined || val === null)) val = 1;
        rowParams.push(val !== undefined ? val : null);
      }

      const cols = fieldKeys.map(k => this.quoteIdentifier(k)).join(', ');
      const placeholders = fieldKeys.map(() => `$${pIdx++}`).join(', ');

      let sql = `INSERT INTO ${table} (${cols}) VALUES (${placeholders})`;

      if (onConflict === 'ignore') {
        sql += ` ON CONFLICT (${conflictKeys.map(k => this.quoteIdentifier(k)).join(', ')}) DO NOTHING`;
      } else if (onConflict === 'update') {
        const updateClauses = fieldKeys
          .filter(k => !conflictKeys.includes(k) && k !== 'created_at' && k !== '_lock_version')
          .map(k => `${this.quoteIdentifier(k)} = EXCLUDED.${this.quoteIdentifier(k)}`);

        if (entity.spec.settings?.optimistic_locking !== false) {
          updateClauses.push(`${this.quoteIdentifier('_lock_version')} = ${table}.${this.quoteIdentifier('_lock_version')} + 1`);
        }

        if (updateClauses.length > 0) {
          sql += ` ON CONFLICT (${conflictKeys.map(k => this.quoteIdentifier(k)).join(', ')}) DO UPDATE SET ${updateClauses.join(', ')}`;
        }
      }

      try {
        await pool.query(sql, rowParams);
        inserted++;
      } catch (err: any) {
        if (mode === 'atomic') throw err;
        errors.push({ index: inserted, error: err.message });
      }
    }

    return { inserted, updated, errors };
  }

  public softDelete(entity: CompiledEntity, id: string, userId?: string): boolean {
    throw new Error('Use softDeleteAsync in PostgreSQL');
  }

  public async softDeleteAsync(entity: CompiledEntity, id: string, userId?: string): Promise<boolean> {
    const pool = this.client || (await this.getPool());
    const table = this.quoteIdentifier(entity.tableName);
    const now = new Date().toISOString();
    const sql = `UPDATE ${table} SET ${this.quoteIdentifier('deleted_at')} = $1, ${this.quoteIdentifier('deleted_by')} = $2 WHERE ${this.quoteIdentifier('id')} = $3 AND ${this.quoteIdentifier('deleted_at')} IS NULL;`;
    const res = await pool.query(sql, [now, userId || null, id]);
    return res.rowCount > 0;
  }

  public restore(entity: CompiledEntity, id: string): boolean {
    throw new Error('Use restoreAsync in PostgreSQL');
  }

  public hardDelete(entity: CompiledEntity, id: string): boolean {
    throw new Error('Use hardDeleteAsync in PostgreSQL');
  }

  public async transaction<T>(callback: (tx: IDatabaseAdapter) => Promise<T>): Promise<T> {
    if (this.client) {
      // Nested transaction on an already-scoped transaction adapter
      const nextDepth = this.txDepth + 1;
      const spName = `nandi_sp_${nextDepth}`;
      const nestedTx: PostgresAdapter = Object.create(this);
      nestedTx.client = this.client;
      nestedTx.txDepth = nextDepth;

      await this.client.query(`SAVEPOINT ${spName};`);
      try {
        const result = await callback(nestedTx);
        await this.client.query(`RELEASE SAVEPOINT ${spName};`);
        return result;
      } catch (err) {
        await this.client.query(`ROLLBACK TO SAVEPOINT ${spName};`);
        throw err;
      }
    }

    const pool = await this.getPool();
    const client = await pool.connect();
    const txAdapter: PostgresAdapter = Object.create(this);
    txAdapter.client = client;
    txAdapter.txDepth = 1;

    await client.query('BEGIN;');
    try {
      const result = await callback(txAdapter);
      await client.query('COMMIT;');
      return result;
    } catch (err) {
      await client.query('ROLLBACK;');
      throw err;
    } finally {
      txAdapter.client = null;
      client.release();
    }
  }

  private formatPostgresSql(sql: string): string {
    let pIdx = 1;
    return sql.replace(/\?/g, () => `$${pIdx++}`);
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const pool = await this.getPool();
    const client = this.client || pool;
    const formatted = this.formatPostgresSql(sql);
    const res = await client.query(formatted, params);
    return res.rows as T[];
  }

  public async execute(sql: string, params: any[] = []): Promise<any> {
    const pool = await this.getPool();
    const client = this.client || pool;
    const formatted = this.formatPostgresSql(sql);
    return await client.query(formatted, params);
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
