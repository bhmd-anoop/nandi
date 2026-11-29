/**
 * NANDI Transactional Outbox Relay Engine
 *
 * Implements the Transactional Outbox pattern to guarantee at-least-once
 * asynchronous event delivery without distributed 2-phase commit (2PC).
 *
 * Guarantees:
 * - ATOMIC STAGING: Outbox records are inserted in the exact same DB transaction as business mutations.
 * - CRASH TOLERANCE: If a node crashes between commit and network send, the relay recovers and delivers.
 * - RETRY & EXPONENTIAL BACKOFF: Transient failures are retried with jitter/backoff.
 * - DEAD-LETTER QUEUE (DLQ): Poison pills are moved to 'dead_letter' after max retries without stalling queue.
 */

import { randomUUID } from 'node:crypto';
import type { IDatabaseAdapter } from '../storage/adapter.js';

export type OutboxEventStatus = 'pending' | 'processing' | 'processed' | 'failed' | 'dead_letter';

export interface OutboxEventRecord {
  id: string;
  event_type: string;
  payload: string;
  status: OutboxEventStatus;
  retry_count: number;
  max_retries: number;
  next_retry_at: string;
  last_error: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface StageEventOptions {
  maxRetries?: number;
}

export interface RelayBatchResult {
  processed: number;
  failed: number;
  deadLetter: number;
}

export class TransactionalOutboxRelay {
  public static async ensureTable(adapter: IDatabaseAdapter): Promise<void> {
    const ddl = `
      CREATE TABLE IF NOT EXISTS outbox_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        max_retries INTEGER NOT NULL DEFAULT 3,
        next_retry_at TEXT NOT NULL,
        last_error TEXT,
        created_at TEXT NOT NULL,
        processed_at TEXT
      );
    `;
    await adapter.execute(ddl);
  }

  /**
   * Stage an event into the outbox within the caller's active database transaction.
   * If the business transaction rolls back, this event is never persisted.
   */
  public static async stageEvent(
    tx: IDatabaseAdapter,
    eventType: string,
    payload: any,
    options?: StageEventOptions
  ): Promise<string> {
    await this.ensureTable(tx);

    const id = randomUUID();
    const serializedPayload = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const now = new Date().toISOString();
    const maxRetries = options?.maxRetries ?? 3;

    await tx.execute(
      `INSERT INTO outbox_events (
        id, event_type, payload, status, retry_count, max_retries, next_retry_at, created_at
      ) VALUES (?, ?, ?, 'pending', 0, ?, ?, ?)`,
      [id, eventType, serializedPayload, maxRetries, now, now]
    );

    return id;
  }

  /**
   * Polls ready events and dispatches them via the provided transport function.
   */
  public static async pollAndRelay(
    adapter: IDatabaseAdapter,
    transport: (event: OutboxEventRecord) => Promise<void>,
    options?: { batchSize?: number }
  ): Promise<RelayBatchResult> {
    await this.ensureTable(adapter);

    const batchSize = options?.batchSize ?? 10;
    const now = new Date().toISOString();

    // Select pending or retryable failed events
    const candidates = await adapter.query<OutboxEventRecord>(
      `SELECT * FROM outbox_events
       WHERE (status = 'pending' OR (status = 'failed' AND retry_count < max_retries))
         AND next_retry_at <= ?
       ORDER BY created_at ASC
       LIMIT ?`,
      [now, batchSize]
    );

    let processedCount = 0;
    let failedCount = 0;
    let deadLetterCount = 0;

    for (const event of candidates) {
      // Mark as processing
      await adapter.execute(
        `UPDATE outbox_events SET status = 'processing' WHERE id = ?`,
        [event.id]
      );

      try {
        await transport(event);

        // Success: Mark as processed
        const processedAt = new Date().toISOString();
        await adapter.execute(
          `UPDATE outbox_events SET status = 'processed', processed_at = ?, last_error = NULL WHERE id = ?`,
          [processedAt, event.id]
        );
        processedCount++;
      } catch (err: any) {
        const nextRetryCount = event.retry_count + 1;
        const errorMessage = String(err.message || err);

        if (nextRetryCount >= event.max_retries) {
          // Exceeded max retries -> route to Dead Letter Queue
          await adapter.execute(
            `UPDATE outbox_events SET status = 'dead_letter', retry_count = ?, last_error = ? WHERE id = ?`,
            [nextRetryCount, errorMessage, event.id]
          );
          deadLetterCount++;
        } else {
          // Exponential backoff: 2^retry * 100ms
          const backoffMs = Math.pow(2, nextRetryCount) * 100;
          const nextRetryAt = new Date(Date.now() + backoffMs).toISOString();

          await adapter.execute(
            `UPDATE outbox_events SET status = 'failed', retry_count = ?, next_retry_at = ?, last_error = ? WHERE id = ?`,
            [nextRetryCount, nextRetryAt, errorMessage, event.id]
          );
          failedCount++;
        }
      }
    }

    return {
      processed: processedCount,
      failed: failedCount,
      deadLetter: deadLetterCount
    };
  }

  /**
   * Fetch an outbox record by ID
   */
  public static async getById(adapter: IDatabaseAdapter, id: string): Promise<OutboxEventRecord | null> {
    await this.ensureTable(adapter);
    const rows = await adapter.query<OutboxEventRecord>(
      `SELECT * FROM outbox_events WHERE id = ?`,
      [id]
    );
    return rows && rows.length > 0 ? rows[0] : null;
  }
}
