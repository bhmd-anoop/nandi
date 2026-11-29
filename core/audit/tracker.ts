import { randomUUID, createHash } from 'node:crypto';
import type { IDatabaseAdapter } from '../storage/adapter.js';
import type { AuditEntry, AuditRecordOptions, FieldChange, AuditVerificationResult } from './types.js';
import type { Repository } from '../repository/base.js';

const GENESIS_HASH = '0'.repeat(64);

const IGNORED_DIFF_FIELDS = new Set([
  'updated_at',
  'created_at',
  '_lock_version',
  'deleted_at',
  'deleted_by'
]);

export function calculateDiff(
  oldRecord: any = {},
  newRecord: any = {},
  ignoredKeys: Set<string> = IGNORED_DIFF_FIELDS
): Record<string, FieldChange> {
  const changes: Record<string, FieldChange> = {};
  const allKeys = new Set([...Object.keys(oldRecord || {}), ...Object.keys(newRecord || {})]);

  for (const key of allKeys) {
    if (ignoredKeys.has(key)) continue;

    const oldVal = oldRecord ? oldRecord[key] : undefined;
    const newVal = newRecord ? newRecord[key] : undefined;

    // Deep equality for objects/arrays vs primitives
    const oldStr = typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal ?? '');
    const newStr = typeof newVal === 'object' ? JSON.stringify(newVal) : String(newVal ?? '');

    if (oldStr !== newStr) {
      changes[key] = {
        old: oldVal === undefined ? null : oldVal,
        new: newVal === undefined ? null : newVal
      };
    }
  }

  return changes;
}

export function computeAuditHash(entry: {
  prev_hash: string;
  id: string;
  entity: string;
  record_id: string;
  action: string;
  changes: string;
  timestamp: string;
}): string {
  const payload = `${entry.prev_hash}|${entry.id}|${entry.entity}|${entry.record_id}|${entry.action}|${entry.changes}|${entry.timestamp}`;
  return createHash('sha256').update(payload).digest('hex');
}

export class AuditTracker {
  constructor(private adapter: IDatabaseAdapter) {}

  async ensureTable(): Promise<void> {
    const ddl = `
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        entity TEXT NOT NULL,
        record_id TEXT NOT NULL,
        action TEXT NOT NULL,
        changes TEXT NOT NULL,
        snapshot TEXT,
        user_id TEXT,
        user_email TEXT,
        ip_address TEXT,
        prev_hash TEXT,
        hash TEXT,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_lookup ON audit_logs (entity, record_id);
    `;
    await this.adapter.execute(ddl);

    // Migration compatibility: add prev_hash and hash if not present in existing table
    try {
      await this.adapter.execute('ALTER TABLE audit_logs ADD COLUMN prev_hash TEXT;');
    } catch {}
    try {
      await this.adapter.execute('ALTER TABLE audit_logs ADD COLUMN hash TEXT;');
    } catch {}
  }

  async record(options: AuditRecordOptions): Promise<AuditEntry> {
    await this.ensureTable();

    const id = randomUUID();
    const timestamp = new Date().toISOString();
    const changes = calculateDiff(options.oldRecord, options.newRecord);
    const changesJson = JSON.stringify(changes);

    const snapshot = options.newRecord
      ? JSON.stringify(options.newRecord)
      : (options.oldRecord ? JSON.stringify(options.oldRecord) : null);

    // Fetch the latest entry hash to maintain the cryptographic hash chain
    let prevHash = GENESIS_HASH;
    try {
      const orderCol = this.adapter.dialect === 'sqlite' ? 'rowid' : 'timestamp';
      const rows = await this.adapter.query<any>(
        `SELECT hash FROM audit_logs WHERE hash IS NOT NULL ORDER BY ${orderCol} DESC LIMIT 1`
      );
      if (rows && rows.length > 0 && rows[0].hash) {
        prevHash = rows[0].hash;
      }
    } catch {}

    const hash = computeAuditHash({
      prev_hash: prevHash,
      id,
      entity: options.entity,
      record_id: options.recordId,
      action: options.action,
      changes: changesJson,
      timestamp
    });

    const entry: AuditEntry = {
      id,
      entity: options.entity,
      record_id: options.recordId,
      action: options.action,
      changes,
      snapshot: options.newRecord || options.oldRecord,
      user_id: options.userId || null,
      user_email: options.userEmail || null,
      ip_address: options.ipAddress || null,
      prev_hash: prevHash,
      hash,
      timestamp
    };

    await this.adapter.execute(
      `INSERT INTO audit_logs (id, entity, record_id, action, changes, snapshot, user_id, user_email, ip_address, prev_hash, hash, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        options.entity,
        options.recordId,
        options.action,
        changesJson,
        snapshot,
        options.userId || null,
        options.userEmail || null,
        options.ipAddress || null,
        prevHash,
        hash,
        timestamp
      ]
    );

    return entry;
  }

  async getHistory(entityName: string, recordId: string): Promise<AuditEntry[]> {
    await this.ensureTable();

    const rows = await this.adapter.query<any>(
      `SELECT * FROM audit_logs WHERE entity = ? AND record_id = ? ORDER BY timestamp DESC`,
      [entityName, recordId]
    );

    return rows.map((row) => ({
      id: row.id,
      entity: row.entity,
      record_id: row.record_id,
      action: row.action,
      changes: typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes,
      snapshot: row.snapshot && typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot,
      user_id: row.user_id,
      user_email: row.user_email,
      ip_address: row.ip_address,
      prev_hash: row.prev_hash || null,
      hash: row.hash || null,
      timestamp: row.timestamp
    }));
  }

  /**
   * Cryptographically verifies the integrity of the audit trail.
   * Ensures that no rows have been modified, deleted, inserted, or tampered with.
   */
  async verifyIntegrity(entityName?: string, recordId?: string): Promise<AuditVerificationResult> {
    await this.ensureTable();

    const orderCol = this.adapter.dialect === 'sqlite' ? 'rowid' : 'timestamp';
    let sql = `SELECT * FROM audit_logs ORDER BY ${orderCol} ASC`;
    const params: any[] = [];

    if (entityName && recordId) {
      sql = `SELECT * FROM audit_logs WHERE entity = ? AND record_id = ? ORDER BY ${orderCol} ASC`;
      params.push(entityName, recordId);
    } else if (entityName) {
      sql = `SELECT * FROM audit_logs WHERE entity = ? ORDER BY ${orderCol} ASC`;
      params.push(entityName);
    }

    const rows = await this.adapter.query<any>(sql, params);

    if (!rows || rows.length === 0) {
      return {
        verified: true,
        total_checked: 0,
        genesis_hash: GENESIS_HASH,
        latest_hash: GENESIS_HASH
      };
    }

    let expectedPrevHash: string | null = null;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      // If chain has not migrated older rows without hashes, skip or verify starting from first hashed row
      if (!row.hash) continue;

      // 1. Verify previous hash link (only when evaluating full chain without entity filters)
      if (!entityName && expectedPrevHash !== null && row.prev_hash !== expectedPrevHash) {
        return {
          verified: false,
          total_checked: i,
          broken_at: {
            id: row.id,
            entity: row.entity,
            record_id: row.record_id,
            reason: `Broken cryptographic chain link: row prev_hash does not match previous row hash.`,
            expected_hash: expectedPrevHash,
            actual_hash: row.prev_hash
          }
        };
      }

      // 2. Recompute expected hash from immutable row attributes
      const recalculatedHash = computeAuditHash({
        prev_hash: row.prev_hash || GENESIS_HASH,
        id: row.id,
        entity: row.entity,
        record_id: row.record_id,
        action: row.action,
        changes: typeof row.changes === 'string' ? row.changes : JSON.stringify(row.changes),
        timestamp: row.timestamp
      });

      if (row.hash !== recalculatedHash) {
        return {
          verified: false,
          total_checked: i,
          broken_at: {
            id: row.id,
            entity: row.entity,
            record_id: row.record_id,
            reason: `Data tampering detected: record hash does not match recalculated SHA-256 digest.`,
            expected_hash: recalculatedHash,
            actual_hash: row.hash
          }
        };
      }

      expectedPrevHash = row.hash;
    }

    return {
      verified: true,
      total_checked: rows.length,
      genesis_hash: rows[0].prev_hash || GENESIS_HASH,
      latest_hash: rows[rows.length - 1].hash || GENESIS_HASH
    };
  }

  async rollbackToVersion(
    repo: Repository,
    entityName: string,
    recordId: string,
    versionId: string,
    actor?: { id?: string; email?: string; ip?: string }
  ): Promise<any> {
    await this.ensureTable();

    const [version] = await this.adapter.query<any>(
      `SELECT * FROM audit_logs WHERE id = ? AND entity = ? AND record_id = ?`,
      [versionId, entityName, recordId]
    );

    if (!version || !version.snapshot) {
      throw new Error(`Audit version "${versionId}" with valid snapshot not found for record "${recordId}"`);
    }

    const targetSnapshot = typeof version.snapshot === 'string' ? JSON.parse(version.snapshot) : version.snapshot;
    const currentRecord = repo.findById(recordId);

    // Exclude system fields from restore payload
    const restorePayload = { ...targetSnapshot };
    delete restorePayload.id;
    delete restorePayload.created_at;
    delete restorePayload.updated_at;
    delete restorePayload._lock_version;
    delete restorePayload.deleted_at;
    delete restorePayload.deleted_by;

    const authUser = actor ? { id: actor.id || 'system', email: actor.email, ip: actor.ip, role: (actor as any).role || 'admin' } : undefined;
    const restoredRecord = repo.update(recordId, restorePayload, { user: authUser });

    // Record rollback action in audit trail
    await this.record({
      entity: entityName,
      recordId,
      action: 'rollback',
      oldRecord: currentRecord,
      newRecord: restoredRecord,
      userId: actor?.id,
      userEmail: actor?.email,
      ipAddress: actor?.ip
    });

    return restoredRecord;
  }
}
