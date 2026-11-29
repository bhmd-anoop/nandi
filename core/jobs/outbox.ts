import { randomUUID } from 'node:crypto';
import type { IDatabaseAdapter } from '../storage/adapter.js';
import type { IJobQueue } from './types.js';

export interface OutboxEvent {
  id: string;
  event_name: string;
  payload: string;
  status: 'pending' | 'dispatched' | 'failed';
  correlation_id?: string;
  created_at: string;
  processed_at?: string;
  error?: string;
}

export async function ensureOutboxTable(adapter: IDatabaseAdapter): Promise<void> {
  const ddl = `
    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      event_name TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      correlation_id TEXT,
      created_at TEXT NOT NULL,
      processed_at TEXT,
      error TEXT
    )
  `;
  await adapter.execute(ddl);
}

export async function recordOutboxEvent(
  adapter: IDatabaseAdapter,
  eventName: string,
  payload: any,
  correlationId?: string
): Promise<string> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);

  await adapter.execute(
    `INSERT INTO outbox_events (id, event_name, payload, status, correlation_id, created_at)
     VALUES (?, ?, ?, 'pending', ?, ?)`,
    [id, eventName, serialized, correlationId || null, now]
  );

  return id;
}

export class OutboxProcessor {
  private adapter: IDatabaseAdapter;
  private queue: IJobQueue;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(adapter: IDatabaseAdapter, queue: IJobQueue) {
    this.adapter = adapter;
    this.queue = queue;
  }

  async processPending(): Promise<number> {
    await ensureOutboxTable(this.adapter);

    // Fetch pending events
    const rows = await this.adapter.query<OutboxEvent>(
      `SELECT * FROM outbox_events WHERE status = 'pending' ORDER BY created_at ASC LIMIT 50`
    );

    if (rows.length === 0) return 0;

    let processedCount = 0;
    const now = new Date().toISOString();

    for (const row of rows) {
      try {
        let parsedPayload = row.payload;
        try {
          parsedPayload = JSON.parse(row.payload);
        } catch {
          // Keep as string if not valid JSON
        }

        await this.queue.dispatch(row.event_name, parsedPayload);

        await this.adapter.execute(
          `UPDATE outbox_events SET status = 'dispatched', processed_at = ? WHERE id = ?`,
          [now, row.id]
        );
        processedCount++;
      } catch (err: any) {
        await this.adapter.execute(
          `UPDATE outbox_events SET status = 'failed', error = ? WHERE id = ?`,
          [err?.message || String(err), row.id]
        );
      }
    }

    return processedCount;
  }

  start(intervalMs = 1000): void {
    if (this.running) return;
    this.running = true;

    this.timer = setInterval(async () => {
      try {
        await this.processPending();
      } catch {
        // Silently retry on next tick
      }
    }, intervalMs);

    if (this.timer && typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
