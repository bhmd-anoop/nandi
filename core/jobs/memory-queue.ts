import { randomUUID } from 'node:crypto';
import type {
  IJobQueue,
  JobDefinition,
  JobRecord,
  JobStatus,
  DispatchOptions,
  JobExecutionContext,
  JobLogger
} from './types.js';

interface InternalQueueItem {
  record: JobRecord;
  definition: JobDefinition;
  delayUntil?: number;
}

export class MemoryJobQueue implements IJobQueue {
  private definitions = new Map<string, JobDefinition>();
  private jobs = new Map<string, JobRecord>();
  private queue: InternalQueueItem[] = [];
  private activeJobs = new Set<string>();
  private activePerJob = new Map<string, number>();
  private isProcessing = false;
  private running = true;
  private maxGlobalConcurrency: number;
  private appInstance?: any;
  private drainResolvers: (() => void)[] = [];

  constructor(options: { maxGlobalConcurrency?: number; app?: any } = {}) {
    this.maxGlobalConcurrency = options.maxGlobalConcurrency ?? 10;
    this.appInstance = options.app;
  }

  register(definition: JobDefinition): void {
    if (!definition.name) {
      throw new Error('Job definition must have a name');
    }
    this.definitions.set(definition.name, definition);
  }

  getDefinition(name: string): JobDefinition | undefined {
    return this.definitions.get(name);
  }

  listDefinitions(): JobDefinition[] {
    return Array.from(this.definitions.values());
  }

  async dispatch<T = any>(
    name: string,
    data: T,
    options: DispatchOptions = {}
  ): Promise<JobRecord<T>> {
    const definition = this.definitions.get(name);
    if (!definition) {
      throw new Error(`Cannot dispatch unregistered job: "${name}"`);
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const record: JobRecord<T> = {
      id,
      name,
      data,
      status: 'queued',
      attempt: 0,
      maxRetries: options.retries ?? definition.retries ?? 0,
      createdAt: now,
      logs: []
    };

    this.jobs.set(id, record);

    const delayUntil = options.delayMs ? Date.now() + options.delayMs : undefined;
    const item: InternalQueueItem = { record, definition, delayUntil };

    if (options.priority === 'high') {
      this.queue.unshift(item);
    } else {
      this.queue.push(item);
    }

    // Process immediately in background
    queueMicrotask(() => this.processNext());

    return { ...record };
  }

  getJob(id: string): JobRecord | undefined {
    return this.jobs.get(id);
  }

  listJobs(filter?: { status?: JobStatus; name?: string; limit?: number }): JobRecord[] {
    let result = Array.from(this.jobs.values());

    if (filter?.status) {
      result = result.filter(j => j.status === filter.status);
    }
    if (filter?.name) {
      result = result.filter(j => j.name === filter.name);
    }

    // Newest first
    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (filter?.limit && filter.limit > 0) {
      result = result.slice(0, filter.limit);
    }

    return result;
  }

  start(): void {
    this.running = true;
    this.processNext();
  }

  async stop(): Promise<void> {
    this.running = false;
  }

  async drain(): Promise<void> {
    if (this.queue.length === 0 && this.activeJobs.size === 0) {
      return;
    }

    return new Promise(resolve => {
      this.drainResolvers.push(resolve);
    });
  }

  clear(): void {
    this.queue = [];
    this.jobs.clear();
    this.activeJobs.clear();
    this.activePerJob.clear();
  }

  private notifyDrainIfEmpty(): void {
    if (this.queue.length === 0 && this.activeJobs.size === 0) {
      while (this.drainResolvers.length > 0) {
        const resolve = this.drainResolvers.shift();
        resolve?.();
      }
    }
  }

  private createLogger(record: JobRecord): JobLogger {
    const append = (level: string, msg: string) => {
      const timestamp = new Date().toISOString();
      const line = `[${timestamp}] [${level.toUpperCase()}] ${msg}`;
      record.logs.push(line);
    };

    return {
      info: (msg: string) => append('info', msg),
      warn: (msg: string) => append('warn', msg),
      error: (msg: string, err?: any) => {
        const detail = err instanceof Error ? `${err.message}\n${err.stack}` : (err ? JSON.stringify(err) : '');
        append('error', detail ? `${msg}: ${detail}` : msg);
      }
    };
  }

  private async processNext(): Promise<void> {
    if (!this.running || this.isProcessing) return;
    this.isProcessing = true;

    try {
      const now = Date.now();

      // Check global concurrency
      if (this.activeJobs.size >= this.maxGlobalConcurrency) {
        return;
      }

      // Find first runnable item
      let targetIndex = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const item = this.queue[i];

        // Check delayed jobs
        if (item.delayUntil && item.delayUntil > now) {
          continue;
        }

        // Check per-job concurrency limit
        const jobLimit = item.definition.concurrency ?? 1;
        const currentActive = this.activePerJob.get(item.definition.name) ?? 0;
        if (currentActive >= jobLimit) {
          continue;
        }

        targetIndex = i;
        break;
      }

      if (targetIndex === -1) {
        // If there are delayed items remaining, schedule a wakeup
        const upcoming = this.queue
          .filter(item => item.delayUntil && item.delayUntil > now)
          .sort((a, b) => (a.delayUntil ?? 0) - (b.delayUntil ?? 0))[0];

        if (upcoming?.delayUntil) {
          const waitTime = Math.max(5, upcoming.delayUntil - now);
          setTimeout(() => this.processNext(), waitTime).unref?.();
        }
        return;
      }

      const [item] = this.queue.splice(targetIndex, 1);
      const { record, definition } = item;

      // Mark as running
      this.activeJobs.add(record.id);
      this.activePerJob.set(definition.name, (this.activePerJob.get(definition.name) ?? 0) + 1);

      record.status = 'running';
      record.startedAt = new Date().toISOString();
      record.attempt += 1;

      // Execute worker asynchronously
      this.executeJob(record, definition).finally(() => {
        this.activeJobs.delete(record.id);
        const count = this.activePerJob.get(definition.name) ?? 1;
        this.activePerJob.set(definition.name, Math.max(0, count - 1));

        this.notifyDrainIfEmpty();
        this.processNext();
      });
    } finally {
      this.isProcessing = false;
    }
  }

  private async executeJob(record: JobRecord, definition: JobDefinition): Promise<void> {
    const logger = this.createLogger(record);
    const startTime = Date.now();

    const ctx: JobExecutionContext = {
      jobId: record.id,
      name: definition.name,
      data: record.data,
      attempt: record.attempt,
      logger,
      app: this.appInstance
    };

    try {
      logger.info(`Starting execution (attempt ${record.attempt}/${record.maxRetries + 1})`);

      // Handle execution with optional timeout
      const timeoutMs = definition.timeoutMs ?? 30000;
      let timer: NodeJS.Timeout | null = null;

      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Job timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      });

      const execPromise = Promise.resolve(definition.handle(ctx));

      const result = await Promise.race([execPromise, timeoutPromise]);
      if (timer) clearTimeout(timer);

      // Succeeded
      record.status = 'completed';
      record.result = result;
      record.completedAt = new Date().toISOString();
      record.durationMs = Date.now() - startTime;
      logger.info(`Job completed successfully in ${record.durationMs}ms`);
    } catch (err: any) {
      record.durationMs = Date.now() - startTime;
      const errorMessage = err instanceof Error ? err.message : String(err);
      record.error = errorMessage;
      logger.error(`Job execution failed: ${errorMessage}`, err);

      // Check if retryable
      if (record.attempt <= record.maxRetries) {
        record.status = 'retrying';
        const backoffBase = definition.backoffMs ?? 1000;
        // Exponential backoff: backoffBase * 2^(attempt - 1)
        const delayMs = backoffBase * Math.pow(2, record.attempt - 1);

        logger.warn(
          `Scheduling retry ${record.attempt}/${record.maxRetries} in ${delayMs}ms`
        );

        const retryItem: InternalQueueItem = {
          record,
          definition,
          delayUntil: Date.now() + delayMs
        };

        this.queue.push(retryItem);
      } else {
        record.status = 'failed';
        record.failedAt = new Date().toISOString();
        logger.error(`Job permanently failed after ${record.attempt} attempts.`);
      }
    }
  }
}
