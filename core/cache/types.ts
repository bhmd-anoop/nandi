export interface CacheStats {
  hits: number;
  misses: number;
  keys: number;
  provider: string;
}

export interface ICacheStore {
  readonly provider: string;
  get<T = any>(key: string): Promise<T | null>;
  set<T = any>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  delPattern(pattern: string): Promise<number>;
  clear(): Promise<void>;
  stats(): CacheStats;
}

export interface CacheConfig {
  provider?: 'memory' | 'redis';
  defaultTtlSeconds?: number;
  maxEntries?: number;
  redisUrl?: string;
}
