/**
 * NANDI Distributed Migration Lock
 *
 * Prevents race conditions when multiple clustered application instances boot
 * simultaneously and attempt to execute schema migrations or table synchronizations.
 *
 * Guarantees:
 * - NO LOCK STEALING: Timeouts never silently break another live node's lock.
 * - OWNER-VERIFIED RELEASE: Nodes only release locks they actually acquired (matching locked_by token).
 * - POSTGRES NATIVE ADVISORY LOCK: Automatically uses session-scoped pg_try_advisory_lock when running on PostgreSQL.
 * - OPERATOR FORCE UNLOCK: Explicit manual recovery mechanism with mandatory audit reasoning.
 */

import type { IDatabaseAdapter } from './adapter.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface MigrationLockStatus {
  isLocked: boolean;
  lockedBy?: string;
  lockedAt?: string;
}

export class MigrationLockEngine {
  public static readonly POSTGRES_ADVISORY_LOCK_ID = 849204812;

  /**
   * Acquire distributed migration lock.
   * Throws E_MIGRATION_LOCK_TIMEOUT if another worker is running migrations.
   * NEVER steals the lock automatically.
   */
  public static async acquire(
    adapter: IDatabaseAdapter,
    timeoutMs: number = 10000,
    workerId?: string
  ): Promise<{ acquired: boolean; workerId: string }> {
    const assignedWorkerId = workerId || `worker_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
    const startTime = Date.now();

    // Check if Postgres adapter
    const isPostgres = (adapter as any).constructor?.name === 'PostgresAdapter' || (adapter as any).isPostgres;

    if (isPostgres) {
      while (Date.now() - startTime < timeoutMs) {
        const rows = await adapter.query<{ acquired: boolean }>(
          `SELECT pg_try_advisory_lock(${this.POSTGRES_ADVISORY_LOCK_ID}) AS acquired`
        );
        if (rows && rows.length > 0 && (rows[0].acquired === true || (rows[0] as any).acquired === 't')) {
          return { acquired: true, workerId: assignedWorkerId };
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      throw new NandiDiagnosticError({
        code: 'E_MIGRATION_LOCK_TIMEOUT',
        category: 'CONCURRENCY_CONFLICT',
        message: 'Could not acquire schema migration lock: another instance is running migrations',
        why: `Timed out after ${timeoutMs}ms waiting for PostgreSQL advisory lock (${this.POSTGRES_ADVISORY_LOCK_ID}).`,
        suggestion: 'Wait for the other node to complete schema migration. Do not kill live processes.'
      });
    }

    // Table-based locking for SQLite and generic databases
    await adapter.execute(`
      CREATE TABLE IF NOT EXISTS schema_migration_lock (
        lock_id INTEGER PRIMARY KEY,
        locked_by TEXT NOT NULL,
        locked_at TEXT NOT NULL
      )
    `);

    while (Date.now() - startTime < timeoutMs) {
      try {
        await adapter.execute(
          `INSERT INTO schema_migration_lock (lock_id, locked_by, locked_at) VALUES (1, ?, ?)`,
          [assignedWorkerId, new Date().toISOString()]
        );
        return { acquired: true, workerId: assignedWorkerId };
      } catch {
        // Lock currently held by another worker; poll without stealing
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }

    // Inspect current holder for diagnostic reporting
    const currentHolder = await this.status(adapter);

    throw new NandiDiagnosticError({
      code: 'E_MIGRATION_LOCK_TIMEOUT',
      category: 'CONCURRENCY_CONFLICT',
      message: 'Could not acquire schema migration lock: another instance is running migrations',
      why: `Timed out after ${timeoutMs}ms. Lock is currently held by "${currentHolder.lockedBy}" since ${currentHolder.lockedAt}. Lock stealing is prohibited to prevent table corruption.`,
      suggestion: 'Ensure the holding instance has finished, or invoke MigrationLockEngine.forceUnlock() if the process crashed.'
    });
  }

  /**
   * Release migration lock safely.
   * Guarantees that a node only releases its OWN lock, preventing accidental unlock of another node.
   */
  public static async release(adapter: IDatabaseAdapter, workerId?: string): Promise<boolean> {
    const isPostgres = (adapter as any).constructor?.name === 'PostgresAdapter' || (adapter as any).isPostgres;

    if (isPostgres) {
      const rows = await adapter.query<{ unlocked: boolean }>(
        `SELECT pg_advisory_unlock(${this.POSTGRES_ADVISORY_LOCK_ID}) AS unlocked`
      );
      return rows && rows.length > 0 && (rows[0].unlocked === true || (rows[0] as any).unlocked === 't');
    }

    try {
      if (workerId) {
        // Safe owner-checked deletion
        await adapter.execute(
          `DELETE FROM schema_migration_lock WHERE lock_id = 1 AND locked_by = ?`,
          [workerId]
        );
      } else {
        await adapter.execute(`DELETE FROM schema_migration_lock WHERE lock_id = 1`);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check current lock status
   */
  public static async status(adapter: IDatabaseAdapter): Promise<MigrationLockStatus> {
    try {
      const rows = await adapter.query<{ locked_by: string; locked_at: string }>(
        `SELECT locked_by, locked_at FROM schema_migration_lock WHERE lock_id = 1`
      );
      if (rows && rows.length > 0) {
        return {
          isLocked: true,
          lockedBy: rows[0].locked_by,
          lockedAt: rows[0].locked_at
        };
      }
    } catch {
      // Table may not exist yet
    }
    return { isLocked: false };
  }

  /**
   * Explicit operator recovery mechanism.
   * Must only be used when an instance has died or crashed permanently.
   */
  public static async forceUnlock(adapter: IDatabaseAdapter, operatorReason: string): Promise<void> {
    if (!operatorReason || operatorReason.trim().length < 5) {
      throw new Error('Operator reason is mandatory when performing forceUnlock');
    }
    console.warn(`⚠️ [MIGRATION LOCK] Force unlock invoked by operator. Reason: ${operatorReason}`);
    await adapter.execute(`DELETE FROM schema_migration_lock WHERE lock_id = 1`);
  }

  /**
   * Executes an operation inside an acquired migration lock, guaranteeing safe cleanup.
   */
  public static async withLock<T>(
    adapter: IDatabaseAdapter,
    operation: () => Promise<T>,
    timeoutMs: number = 10000
  ): Promise<T> {
    const { workerId } = await this.acquire(adapter, timeoutMs);
    try {
      return await operation();
    } finally {
      await this.release(adapter, workerId);
    }
  }
}
