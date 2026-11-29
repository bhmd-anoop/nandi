/**
 * NANDI Idempotency Engine
 *
 * Implements RFC-compliant Idempotency-Key support for mutating HTTP endpoints.
 * Prevents double-charging, duplicate order creation, and re-execution of business transactions.
 */

import { createHash } from 'node:crypto';
import type { IDatabaseAdapter } from '../storage/adapter.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  status_code: number;
  response_body: string;
  created_at: string;
}

export interface IdempotentExecutionResult {
  replayed: boolean;
  statusCode: number;
  responseBody: string;
}

export class IdempotencyEngine {
  public static async ensureTable(adapter: IDatabaseAdapter): Promise<void> {
    const ddl = `
      CREATE TABLE IF NOT EXISTS idempotency_keys (
        key TEXT PRIMARY KEY,
        request_hash TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_body TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `;
    await adapter.execute(ddl);
  }

  public static computeRequestHash(method: string, path: string, body: any): string {
    const payloadStr = typeof body === 'string' ? body : JSON.stringify(body || {});
    return createHash('sha256')
      .update(`${method.toUpperCase()}:${path}:${payloadStr}`)
      .digest('hex');
  }

  public static async executeIdempotent<T>(
    adapter: IDatabaseAdapter,
    key: string,
    requestHash: string,
    operation: () => Promise<{ statusCode: number; body: T }>
  ): Promise<IdempotentExecutionResult> {
    await this.ensureTable(adapter);

    // 1. Check if key already exists
    const existing = await adapter.query<IdempotencyRecord>(
      `SELECT * FROM idempotency_keys WHERE key = ?`,
      [key]
    );

    if (existing && existing.length > 0) {
      const rec = existing[0];
      if (rec.request_hash !== requestHash) {
        throw new NandiDiagnosticError({
          code: 'E_IDEMPOTENCY_CONFLICT',
          category: 'BUSINESS_RULE',
          message: `Idempotency-Key "${key}" was previously used with a different request payload`,
          why: 'The same idempotency key cannot be re-used for different operations or differing payloads.',
          suggestion: 'Generate a new unique UUID for this operation, or verify your payload matches the original request.'
        });
      }

      // Replay stored response
      return {
        replayed: true,
        statusCode: rec.status_code,
        responseBody: rec.response_body
      };
    }

    // 2. Execute new operation
    const result = await operation();
    const serializedBody = typeof result.body === 'string' ? result.body : JSON.stringify(result.body);
    const now = new Date().toISOString();

    // 3. Persist idempotency record
    await adapter.execute(
      `INSERT INTO idempotency_keys (key, request_hash, status_code, response_body, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [key, requestHash, result.statusCode, serializedBody, now]
    );

    return {
      replayed: false,
      statusCode: result.statusCode,
      responseBody: serializedBody
    };
  }
}
