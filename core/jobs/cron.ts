import type { IJobQueue } from './types.js';

/**
 * Standard 5-field cron parser and matcher.
 * Format: minute (0-59) hour (0-23) dayOfMonth (1-31) month (1-12) dayOfWeek (0-7, 0/7=Sun)
 */
export function parseCronField(field: string, min: number, max: number): Set<number> {
  const values = new Set<number>();
  const parts = field.split(',');

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    if (trimmed === '*') {
      for (let i = min; i <= max; i++) values.add(i);
    } else if (trimmed.includes('/')) {
      const [rangeStr, stepStr] = trimmed.split('/');
      const step = parseInt(stepStr, 10);
      if (isNaN(step) || step <= 0) {
        throw new Error(`Invalid cron step: "${trimmed}"`);
      }

      let start = min;
      let end = max;
      if (rangeStr !== '*') {
        if (rangeStr.includes('-')) {
          const [rStart, rEnd] = rangeStr.split('-').map(Number);
          start = rStart;
          end = rEnd;
        } else {
          start = parseInt(rangeStr, 10);
        }
      }

      for (let i = start; i <= end; i += step) {
        if (i >= min && i <= max) values.add(i);
      }
    } else if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-').map(Number);
      if (isNaN(startStr) || isNaN(endStr) || startStr > endStr) {
        throw new Error(`Invalid cron range: "${trimmed}"`);
      }
      for (let i = startStr; i <= endStr; i++) {
        if (i >= min && i <= max) values.add(i);
      }
    } else {
      const val = parseInt(trimmed, 10);
      if (isNaN(val) || val < min || val > max) {
        throw new Error(`Invalid cron value: "${trimmed}" (expected ${min}-${max})`);
      }
      values.add(val);
    }
  }

  return values;
}

export interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
}

export function parseCronExpression(expression: string): ParsedCron {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(
      `Invalid cron expression "${expression}": expected 5 fields (minute hour dayOfMonth month dayOfWeek), got ${parts.length}`
    );
  }

  const [minStr, hourStr, domStr, monthStr, dowStr] = parts;

  const minutes = parseCronField(minStr, 0, 59);
  const hours = parseCronField(hourStr, 0, 23);
  const daysOfMonth = parseCronField(domStr, 1, 31);
  const months = parseCronField(monthStr, 1, 12);
  const rawDow = parseCronField(dowStr, 0, 7);

  // Normalize day of week (0 and 7 are both Sunday in standard cron)
  const daysOfWeek = new Set<number>();
  for (const d of rawDow) {
    daysOfWeek.add(d === 7 ? 0 : d);
  }

  return { minutes, hours, daysOfMonth, months, daysOfWeek };
}

export function matchesCron(expression: string, date: Date = new Date()): boolean {
  const parsed = parseCronExpression(expression);

  const min = date.getMinutes();
  const hour = date.getHours();
  const dom = date.getDate();
  const month = date.getMonth() + 1; // 1-indexed
  const dow = date.getDay(); // 0 = Sun, 6 = Sat

  return (
    parsed.minutes.has(min) &&
    parsed.hours.has(hour) &&
    parsed.daysOfMonth.has(dom) &&
    parsed.months.has(month) &&
    parsed.daysOfWeek.has(dow)
  );
}

export interface CronScheduleEntry {
  jobName: string;
  expression: string;
  data?: any;
  lastRun?: Date;
}

export class CronScheduler {
  private entries: CronScheduleEntry[] = [];
  private timer: NodeJS.Timeout | null = null;
  private queue: IJobQueue;
  private running = false;

  constructor(queue: IJobQueue) {
    this.queue = queue;
  }

  schedule(jobName: string, expression: string, data: any = {}): void {
    // Validate expression early
    parseCronExpression(expression);
    this.entries.push({ jobName, expression, data });
  }

  getEntries(): readonly CronScheduleEntry[] {
    return this.entries;
  }

  /**
   * Evaluates all registered schedules against the target date.
   * Dispatches any jobs whose cron matches the current minute.
   * Useful for testing and manual tick invocation.
   */
  tick(date: Date = new Date()): string[] {
    const triggered: string[] = [];
    const rounded = new Date(date);
    rounded.setSeconds(0, 0);

    for (const entry of this.entries) {
      if (matchesCron(entry.expression, rounded)) {
        // Prevent duplicate trigger in the same minute
        if (entry.lastRun && entry.lastRun.getTime() === rounded.getTime()) {
          continue;
        }

        entry.lastRun = rounded;
        this.queue.dispatch(entry.jobName, entry.data);
        triggered.push(entry.jobName);
      }
    }

    return triggered;
  }

  start(intervalMs = 1000): void {
    if (this.running) return;
    this.running = true;

    let lastCheckedMinute = -1;
    this.timer = setInterval(() => {
      const now = new Date();
      const currentMinute = now.getMinutes();

      if (currentMinute !== lastCheckedMinute) {
        lastCheckedMinute = currentMinute;
        this.tick(now);
      }
    }, intervalMs);

    // Unref so the interval doesn't hold the Node process open on exit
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

  clear(): void {
    this.stop();
    this.entries = [];
  }
}
