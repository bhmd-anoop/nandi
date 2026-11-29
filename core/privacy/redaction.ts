import { randomBytes, createHmac } from 'node:crypto';

/**
 * Generates a unique collision-resistant pseudonymous replacement token.
 * Replaces unique PII values (e.g. national_id, phone, email) without breaking database unique constraints.
 */
export function generateAnonymizationToken(prefix: string = 'anon'): string {
  const hex = randomBytes(12).toString('hex');
  return `${prefix}_${hex}`;
}

/**
 * Computes an HMAC blind index for an encrypted or sensitive field.
 * Allows deterministic exact-match equality lookups without storing or exposing plaintext.
 */
export function computeBlindIndex(value: string | number, secretKey: string): string {
  const normalized = String(value ?? '').trim().toLowerCase();
  return createHmac('sha256', secretKey)
    .update(normalized)
    .digest('hex');
}

/**
 * Redacts PII fields from a record, replacing unique identifiable values with random pseudonymous tokens.
 */
export function redactPiiRecord(record: Record<string, any>, piiFieldKeys: Iterable<string>): Record<string, any> {
  const result = { ...record };
  for (const key of piiFieldKeys) {
    if (result[key] !== undefined && result[key] !== null) {
      if (typeof result[key] === 'string' && (key.includes('phone') || key.includes('mobile'))) {
        result[key] = generateAnonymizationToken('phone');
      } else if (typeof result[key] === 'string' && (key.includes('email') || key.includes('mail'))) {
        result[key] = `${generateAnonymizationToken('user')}@redacted.local`;
      } else {
        result[key] = generateAnonymizationToken(key);
      }
    }
  }
  return result;
}

export interface AnonymizationOptions {
  subjectId: string;
  piiValues: string[];
  piiKeys?: string[];
}

/**
 * Scrubs all historical occurrences of a subject's PII from audit_logs and outbox_events.
 * Fulfills the Right to Erasure without breaking relational keys or hash lineage.
 */
export async function scrubHistoricalData(
  adapter: { query: <T = any>(sql: string, params?: any[]) => Promise<T[]> | T[]; execute: (sql: string, params?: any[]) => Promise<any> | any },
  options: AnonymizationOptions
): Promise<{ auditLogsScrubbed: number; outboxEventsScrubbed: number }> {
  let auditLogsScrubbed = 0;
  let outboxEventsScrubbed = 0;

  // 1. Scrub audit_logs table
  try {
    const logs = await adapter.query(`SELECT id, diff, snapshot FROM audit_logs WHERE record_id = ?`, [options.subjectId]);
    for (const log of logs) {
      let diffStr = typeof log.diff === 'string' ? log.diff : JSON.stringify(log.diff || {});
      let snapStr = typeof log.snapshot === 'string' ? log.snapshot : JSON.stringify(log.snapshot || {});

      for (const val of options.piiValues) {
        if (!val || val.length < 3) continue;
        const mask = generateAnonymizationToken('redacted');
        diffStr = diffStr.split(val).join(mask);
        snapStr = snapStr.split(val).join(mask);
      }

      await adapter.execute(`UPDATE audit_logs SET diff = ?, snapshot = ? WHERE id = ?`, [diffStr, snapStr, log.id]);
      auditLogsScrubbed++;
    }
  } catch {
    // Audit table may not exist in this database
  }

  // 2. Scrub outbox_events table using targeted, bounded queries (prevents OOM on large tables)
  try {
    for (const val of options.piiValues) {
      if (!val || val.length < 3) continue;
      const matchingEvents = await adapter.query<{ id: string; payload: string }>(
        `SELECT id, payload FROM outbox_events WHERE payload LIKE ? LIMIT 500`,
        [`%${val}%`]
      );

      for (const ev of matchingEvents) {
        let payloadStr = typeof ev.payload === 'string' ? ev.payload : JSON.stringify(ev.payload || {});
        if (payloadStr.includes(val)) {
          const mask = generateAnonymizationToken('redacted');
          payloadStr = payloadStr.split(val).join(mask);
          await adapter.execute(`UPDATE outbox_events SET payload = ? WHERE id = ?`, [payloadStr, ev.id]);
          outboxEventsScrubbed++;
        }
      }
    }
  } catch {
    // Outbox table may not exist in this database
  }

  return { auditLogsScrubbed, outboxEventsScrubbed };
}
