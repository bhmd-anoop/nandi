import { IDatabaseAdapter } from './adapter.js';
import { SQLiteAdapter } from './sqlite.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

/**
 * Creates and returns the appropriate IDatabaseAdapter based on the connection URL.
 * Supports SQLite (native zero-dependency) and PostgreSQL (dynamic import).
 */
export async function createDatabaseAdapter(url: string): Promise<IDatabaseAdapter> {
  const trimmed = url.trim();

  // SQLite Connection (e.g. sqlite://./data/nandi.db or :memory:)
  if (trimmed === ':memory:' || trimmed.startsWith('sqlite://')) {
    const filePath = trimmed === ':memory:' ? ':memory:' : trimmed.replace(/^sqlite:\/\//, '');
    return new SQLiteAdapter(filePath);
  }

  // PostgreSQL Connection (e.g. postgres://user:pass@host:5432/dbname)
  if (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) {
    try {
      await import('pg');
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
    const { PostgresAdapter } = await import('./postgres.js');
    return new PostgresAdapter(trimmed);
  }

  // MySQL / MariaDB Connection (e.g. mysql://user:pass@host:3306/dbname)
  if (trimmed.startsWith('mysql://') || trimmed.startsWith('mariadb://')) {
    try {
      await import('mysql2/promise');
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
    const { MySQLAdapter } = await import('./mysql.js');
    return new MySQLAdapter(trimmed);
  }

  throw new NandiDiagnosticError({
    code: 'E_STORAGE_UNSUPPORTED_DIALECT',
    category: 'CONFIG',
    message: `Unsupported database URL scheme: "${trimmed}"`,
    why: 'Nandi currently supports "sqlite://", "postgres://", and "mysql://" connection schemes.',
    suggestion: 'Use "sqlite://./data/nandi.db", "postgres://user:pass@localhost:5432/mydb", or "mysql://user:pass@localhost:3306/mydb".',
    validOptions: ['sqlite://', 'postgres://', 'postgresql://', 'mysql://', 'mariadb://', ':memory:']
  });
}
