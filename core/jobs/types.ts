export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'retrying';

export interface JobLogger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string, err?: any): void;
}

export interface JobExecutionContext<T = any> {
  jobId: string;
  name: string;
  data: T;
  attempt: number;
  logger: JobLogger;
  app?: any;
}

export interface JobDefinition<T = any> {
  name: string;
  cron?: string;
  concurrency?: number;
  retries?: number;
  backoffMs?: number;
  timeoutMs?: number;
  handle: (ctx: JobExecutionContext<T>) => Promise<any> | any;
}

export interface JobRecord<T = any> {
  id: string;
  name: string;
  data: T;
  status: JobStatus;
  attempt: number;
  maxRetries: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  failedAt?: string;
  error?: string;
  result?: any;
  logs: string[];
  durationMs?: number;
}

export interface DispatchOptions {
  priority?: 'normal' | 'high' | 'low';
  delayMs?: number;
  retries?: number;
}

export interface IJobQueue {
  register(definition: JobDefinition): void;
  getDefinition(name: string): JobDefinition | undefined;
  listDefinitions(): JobDefinition[];
  dispatch<T = any>(name: string, data: T, options?: DispatchOptions): Promise<JobRecord<T>>;
  getJob(id: string): JobRecord | undefined;
  listJobs(filter?: { status?: JobStatus; name?: string; limit?: number }): JobRecord[];
  start(): void;
  stop(): Promise<void>;
  drain(): Promise<void>;
  clear(): void;
}
