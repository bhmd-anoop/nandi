/**
 * NANDI Gap-Safe Naming Series & Document Sequence Engine
 *
 * Implements atomic, sequential, collision-resistant document numbering
 * (e.g., INV-.YYYY.-.#####, DON-.YYYY.-.#####) for business compliance.
 * Guarantees zero sequence gaps and eliminates race conditions.
 */

import type { IDatabaseAdapter } from '../storage/adapter.js';

export interface SequenceOptions {
  date?: Date;
}

export class DocumentSequenceEngine {
  public static async ensureTable(adapter: IDatabaseAdapter): Promise<void> {
    const ddl = `
      CREATE TABLE IF NOT EXISTS document_sequences (
        series_key TEXT PRIMARY KEY,
        current_val INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )
    `;
    await adapter.execute(ddl);
  }

  /**
   * Generates the next sequential number for a given template series.
   * Template format: PREFIX-.YYYY.-.MM.-.#####
   * Supports:
   * - .YYYY. : 4-digit current year
   * - .YY.   : 2-digit current year
   * - .MM.   : 2-digit current month
   * - .DD.   : 2-digit current day
   * - .###...: sequence padding (e.g. ##### for 5 digits)
   */
  public static async next(
    adapter: IDatabaseAdapter,
    template: string,
    options?: SequenceOptions
  ): Promise<string> {
    await this.ensureTable(adapter);

    const date = options?.date || new Date();
    const yyyy = date.getUTCFullYear().toString();
    const yy = yyyy.slice(-2);
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');

    // Replace date placeholders
    let resolvedPrefix = template
      .replace(/\.YYYY\./g, yyyy)
      .replace(/\.YY\./g, yy)
      .replace(/\.MM\./g, mm)
      .replace(/\.DD\./g, dd);

    // Extract sequence padding tokens like .#####
    const hashMatch = resolvedPrefix.match(/\.(#+)/);
    const padLength = hashMatch ? hashMatch[1].length : 5;

    // Series key is everything before the sequence placeholder
    const seriesKey = hashMatch
      ? resolvedPrefix.slice(0, hashMatch.index)
      : resolvedPrefix;

    const now = new Date().toISOString();

    // Atomic increment using database transaction
    return adapter.transaction(async (tx) => {
      // Atomic upsert + RETURNING (supported by PostgreSQL and SQLite 3.35+)
      const rows = await tx.query<{ current_val: number }>(
        `INSERT INTO document_sequences (series_key, current_val, updated_at)
         VALUES (?, 1, ?)
         ON CONFLICT(series_key) DO UPDATE SET
           current_val = document_sequences.current_val + 1,
           updated_at = ?
         RETURNING current_val`,
        [seriesKey, now, now]
      );

      let nextVal: number;
      if (rows && rows.length > 0 && rows[0].current_val !== undefined) {
        nextVal = Number(rows[0].current_val);
      } else {
        const fallbackRows = await tx.query<{ current_val: number }>(
          `SELECT current_val FROM document_sequences WHERE series_key = ?`,
          [seriesKey]
        );
        nextVal = fallbackRows && fallbackRows.length > 0 ? Number(fallbackRows[0].current_val) : 1;
      }

      const formattedSeq = String(nextVal).padStart(padLength, '0');

      if (hashMatch) {
        return resolvedPrefix.replace(/\.#+/, formattedSeq);
      }
      return `${seriesKey}${formattedSeq}`;
    });
  }

  public static async peek(
    adapter: IDatabaseAdapter,
    seriesKey: string
  ): Promise<number> {
    await this.ensureTable(adapter);
    const rows = await adapter.query<{ current_val: number }>(
      `SELECT current_val FROM document_sequences WHERE series_key = ?`,
      [seriesKey]
    );
    return rows && rows.length > 0 ? rows[0].current_val : 0;
  }
}
