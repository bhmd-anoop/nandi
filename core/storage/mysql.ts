import { CompiledEntity, QueryOptions } from '../schema/types.js';
import { validateQueryAgainstEntity } from '../schema/compiler.js';
import { IDatabaseAdapter, BulkSaveOptions, BulkSaveResult } from './adapter.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

/**
 * MySQL / MariaDB Storage Adapter.
 * Uses dynamic import of 'mysql2/promise' to prevent bloat when running in SQLite-only mode.
 */
export class MySQLAdapter implements IDatabaseAdapter {
  public readonly dialect = 'mysql' as const;
  private pool: any;
  private txDepth = 0;
  private connection: any = null; // Bound connection during active transactions

  constructor(private connectionConfig: string | any) {}

  private async getPool(): Promise<any> {
    if (!this.pool) {
      let mysql: any;
      try {
        mysql = await import('mysql2/promise');
      } catch (err: any) {
        if (err.code === 'ERR_MODULE_NOT_FOUND' || err.message?.includes('mysql2')) {
          throw new NandiDiagnosticError({
            code: 'E_STORAGE_MISSING_DRIVER',
            category: 'CONFIG',
            message: 'MySQL driver "mysql2" is not installed',
            why: 'The database URL specifies MySQL, but the required "mysql2" package was not found.',
            suggestion: 'Install the MySQL driver by running: npm install mysql2'
          });
        }
        throw err;
      }
      const createPool = mysql.createPool || mysql.default?.createPool;
      this.pool = createPool(this.connectionConfig);
    }
    return this.pool;
  }

  public quoteIdentifier(identifier: string): string {
    return `\`${identifier.replace(/`/g, '``')}\``;
  }

  public async syncTable(entity: CompiledEntity): Promise<void> {
    const table = this.quoteIdentifier(entity.tableName);
    const softDeleteEnabled = entity.spec.settings?.soft_delete !== false;
    const optimisticLocking = entity.spec.settings?.optimistic_locking !== false;

    const cols: string[] = [
      `${this.quoteIdentifier('id')} VARCHAR(255) PRIMARY KEY`,
      `${this.quoteIdentifier('created_at')} DATETIME(3) NULL`,
      `${this.quoteIdentifier('updated_at')} DATETIME(3) NULL`
    ];

    if (softDeleteEnabled) {
      cols.push(`${this.quoteIdentifier('deleted_at')} DATETIME(3) NULL`);
      cols.push(`${this.quoteIdentifier('deleted_by')} VARCHAR(255) NULL`);
    }

    if (optimisticLocking) {
      cols.push(`${this.quoteIdentifier('_lock_version')} INT NOT NULL DEFAULT 1`);
    }

    for (const field of entity.spec.fields) {
      if (field.key === 'id') continue;
      if (field.virtual) continue;
      let colType = 'TEXT';
      if (field.type === 'number') colType = 'BIGINT';
      else if (field.type === 'currency' || field.type === 'decimal') colType = 'DECIMAL(18, 4)';
      else if (field.type === 'boolean') colType = 'TINYINT(1)';
      else if (field.type === 'json') colType = 'JSON';
      else if (field.type === 'string' && field.unique) colType = 'VARCHAR(255)';

      const notNull = field.required ? ' NOT NULL' : '';
      const unique = field.unique && !softDeleteEnabled ? ' UNIQUE' : '';

      cols.push(`${this.quoteIdentifier(field.key)} ${colType}${notNull}${unique}`);
    }

    const ddl = `CREATE TABLE IF NOT EXISTS ${table} (\n  ${cols.join(',\n  ')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`;
    await this.execute(ddl);

    // Create indexes for searchable and relation fields
    for (const field of entity.spec.fields) {
      if (field.key === 'id') continue;
      if (field.searchable || field.type === 'relation') {
        const idxName = `idx_${entity.tableName}_${field.key}`;
        try {
          await this.execute(`CREATE INDEX ${this.quoteIdentifier(idxName)} ON ${table} (${this.quoteIdentifier(field.key)});`);
        } catch {
          // Index might already exist
        }
      }
    }
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.connection) {
      const [rows] = await this.connection.query(sql, params);
      return rows as T[];
    }
    const pool = await this.getPool();
    const [rows] = await pool.query(sql, params);
    return rows as T[];
  }

  public async execute(sql: string, params: any[] = []): Promise<any> {
    if (this.connection) {
      const [result] = await this.connection.execute(sql, params);
      return result;
    }
    const pool = await this.getPool();
    const [result] = await pool.execute(sql, params);
    return result;
  }

  public async transaction<T>(callback: (tx: IDatabaseAdapter) => Promise<T>): Promise<T> {
    const pool = await this.getPool();
    if (this.connection) {
      // Nested transaction via SAVEPOINT
      this.txDepth++;
      const sp = `sp_${this.txDepth}`;
      await this.connection.query(`SAVEPOINT ${sp}`);
      try {
        const result = await callback(this);
        await this.connection.query(`RELEASE SAVEPOINT ${sp}`);
        this.txDepth--;
        return result;
      } catch (err) {
        await this.connection.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        this.txDepth--;
        throw err;
      }
    }

    const conn = await pool.getConnection();
    await conn.beginTransaction();
    const txAdapter = new MySQLAdapter(this.connectionConfig);
    txAdapter.connection = conn;
    txAdapter.pool = pool;

    try {
      const result = await callback(txAdapter);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  public findMany(entity: CompiledEntity, options: QueryOptions = {}): any[] {
    throw new Error('MySQL requires async queries. Use repo.findManyAsync() or .stream().');
  }

  public async findManyAsync(entity: CompiledEntity, options: QueryOptions = {}): Promise<any[]> {
    validateQueryAgainstEntity(entity, options);
    const table = this.quoteIdentifier(entity.tableName);
    const selectCols = options.select && options.select.length > 0
      ? options.select.map(f => this.quoteIdentifier(f)).join(', ')
      : '*';

    const whereClauses: string[] = [];
    const params: any[] = [];

    const softDeleteEnabled = entity.spec.settings?.soft_delete !== false;
    if (softDeleteEnabled && !options.includeDeleted) {
      whereClauses.push(`${this.quoteIdentifier('deleted_at')} IS NULL`);
    }

    if (options.filters && options.filters.length > 0) {
      for (const f of options.filters) {
        const col = this.quoteIdentifier(f.field);
        switch (f.operator) {
          case 'eq':
            whereClauses.push(`${col} = ?`);
            params.push(f.value);
            break;
          case 'neq':
            whereClauses.push(`${col} != ?`);
            params.push(f.value);
            break;
          case 'gt':
            whereClauses.push(`${col} > ?`);
            params.push(f.value);
            break;
          case 'gte':
            whereClauses.push(`${col} >= ?`);
            params.push(f.value);
            break;
          case 'lt':
            whereClauses.push(`${col} < ?`);
            params.push(f.value);
            break;
          case 'lte':
            whereClauses.push(`${col} <= ?`);
            params.push(f.value);
            break;
          case 'like':
            whereClauses.push(`${col} LIKE ?`);
            params.push(`%${f.value}%`);
            break;
          case 'in':
            const placeholders = f.value.map(() => '?').join(', ');
            whereClauses.push(`${col} IN (${placeholders})`);
            params.push(...f.value);
            break;
        }
      }
    }

    if (options.cursor) {
      whereClauses.push(`${this.quoteIdentifier(options.cursor.field)} > ?`);
      params.push(options.cursor.value);
    }

    let sql = `SELECT ${selectCols} FROM ${table}`;
    if (whereClauses.length > 0) {
      sql += ` WHERE ${whereClauses.join(' AND ')}`;
    }

    if (options.sort && options.sort.length > 0) {
      const orderParts = options.sort.map(s => `${this.quoteIdentifier(s.field)} ${s.direction.toUpperCase()}`);
      sql += ` ORDER BY ${orderParts.join(', ')}`;
    } else {
      sql += ` ORDER BY ${this.quoteIdentifier('id')} ASC`;
    }

    if (options.limit) {
      sql += ` LIMIT ?`;
      params.push(options.limit);
      if (options.offset) {
        sql += ` OFFSET ?`;
        params.push(options.offset);
      }
    }

    return this.query(sql, params);
  }

  public async *stream(
    entity: CompiledEntity,
    options: Omit<QueryOptions, 'offset'> & { chunkSize?: number } = {}
  ): AsyncIterable<any[]> {
    const chunkSize = options.chunkSize || 500;
    let lastId: string | null = null;

    while (true) {
      const currentOpts: QueryOptions = {
        ...options,
        limit: chunkSize,
        unclampedLimit: true,
        sort: [{ field: 'id', direction: 'asc' }]
      };

      if (lastId !== null) {
        currentOpts.cursor = { field: 'id', value: lastId, id: lastId };
      }

      const rows = await this.findManyAsync(entity, currentOpts);
      if (rows.length === 0) break;

      yield rows;
      if (rows.length < chunkSize) break;
      lastId = rows[rows.length - 1].id;
    }
  }

  public async bulkSave(
    entity: CompiledEntity,
    input: any | any[] | AsyncIterable<any>,
    options: BulkSaveOptions = {}
  ): Promise<BulkSaveResult> {
    const mode = options.mode || 'collect-errors';
    const records = Array.isArray(input) ? input : [input];
    let inserted = 0;
    let updated = 0;
    const errors: { index: number; error: string; code?: string }[] = [];

    const saveRecord = async (record: any, index: number) => {
      try {
        const id = record.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

        const fieldsToInsert = { ...record, id };
        if (!fieldsToInsert.created_at) fieldsToInsert.created_at = now;
        fieldsToInsert.updated_at = now;

        const keys = Object.keys(fieldsToInsert);
        const cols = keys.map(k => this.quoteIdentifier(k)).join(', ');
        const placeholders = keys.map(() => '?').join(', ');
        const values = Object.values(fieldsToInsert);

        const updateAssignments = keys
          .filter(k => k !== 'id' && k !== 'created_at')
          .map(k => `${this.quoteIdentifier(k)} = VALUES(${this.quoteIdentifier(k)})`)
          .join(', ');

        const sql = `INSERT INTO ${this.quoteIdentifier(entity.tableName)} (${cols}) VALUES (${placeholders})
          ON DUPLICATE KEY UPDATE ${updateAssignments || `${this.quoteIdentifier('updated_at')} = VALUES(${this.quoteIdentifier('updated_at')})`}`;

        const res = await this.execute(sql, values);
        if (res.affectedRows === 1) inserted++;
        else updated++;
      } catch (err: any) {
        errors.push({ index, error: err.message, code: err.code });
        if (mode === 'atomic') throw err;
      }
    };

    if (mode === 'atomic') {
      await this.transaction(async () => {
        for (let i = 0; i < records.length; i++) {
          await saveRecord(records[i], i);
        }
      });
    } else {
      for (let i = 0; i < records.length; i++) {
        await saveRecord(records[i], i);
      }
    }

    return { inserted, updated, errors };
  }

  public softDelete(entity: CompiledEntity, id: string, userId?: string): boolean {
    throw new Error('Use softDeleteAsync in MySQL');
  }

  public async softDeleteAsync(entity: CompiledEntity, id: string, userId?: string): Promise<boolean> {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const sql = `UPDATE ${this.quoteIdentifier(entity.tableName)} SET ${this.quoteIdentifier('deleted_at')} = ?, ${this.quoteIdentifier('deleted_by')} = ? WHERE ${this.quoteIdentifier('id')} = ? AND ${this.quoteIdentifier('deleted_at')} IS NULL`;
    const res = await this.execute(sql, [now, userId || null, id]);
    return res.affectedRows > 0;
  }

  public restore(entity: CompiledEntity, id: string): boolean {
    throw new Error('Use restoreAsync in MySQL');
  }

  public async restoreAsync(entity: CompiledEntity, id: string): Promise<boolean> {
    const sql = `UPDATE ${this.quoteIdentifier(entity.tableName)} SET ${this.quoteIdentifier('deleted_at')} = NULL, ${this.quoteIdentifier('deleted_by')} = NULL WHERE ${this.quoteIdentifier('id')} = ?`;
    const res = await this.execute(sql, [id]);
    return res.affectedRows > 0;
  }

  public hardDelete(entity: CompiledEntity, id: string): boolean {
    throw new Error('Use hardDeleteAsync in MySQL');
  }

  public async hardDeleteAsync(entity: CompiledEntity, id: string): Promise<boolean> {
    const sql = `DELETE FROM ${this.quoteIdentifier(entity.tableName)} WHERE ${this.quoteIdentifier('id')} = ?`;
    const res = await this.execute(sql, [id]);
    return res.affectedRows > 0;
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
