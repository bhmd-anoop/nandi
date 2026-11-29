import type { ICacheStore, CacheStats } from './types.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number | null; // null = never expires
  lastAccessed: number;
}

export class MemoryCacheStore implements ICacheStore {
  readonly provider = 'memory';
  private store = new Map<string, CacheEntry<any>>();
  private hits = 0;
  private misses = 0;
  private maxEntries: number;
  private defaultTtl: number;

  constructor(options: { maxEntries?: number; defaultTtlSeconds?: number } = {}) {
    this.maxEntries = options.maxEntries || 10000;
    this.defaultTtl = options.defaultTtlSeconds || 300; // 5 min default
  }

  public getSync<T = any>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }

    const now = Date.now();
    if (entry.expiresAt !== null && now > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return null;
    }

    entry.lastAccessed = now;
    this.hits++;
    return typeof entry.value === 'object' && entry.value !== null
      ? JSON.parse(JSON.stringify(entry.value))
      : entry.value;
  }

  public setSync<T = any>(key: string, value: T, ttlSeconds?: number): void {
    const effectiveTtl = ttlSeconds !== undefined ? ttlSeconds : this.defaultTtl;
    const now = Date.now();
    const expiresAt = effectiveTtl > 0 ? now + effectiveTtl * 1000 : null;

    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      this.evictLru();
    }

    this.store.set(key, {
      value: typeof value === 'object' && value !== null ? JSON.parse(JSON.stringify(value)) : value,
      expiresAt,
      lastAccessed: now
    });
  }

  public delSync(key: string): void {
    this.store.delete(key);
  }

  public delPatternSync(pattern: string): number {
    const regexPattern = '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
    const regex = new RegExp(regexPattern);

    let deletedCount = 0;
    for (const key of this.store.keys()) {
      if (regex.test(key)) {
        this.store.delete(key);
        deletedCount++;
      }
    }
    return deletedCount;
  }

  public async get<T = any>(key: string): Promise<T | null> {
    return this.getSync<T>(key);
  }

  public async set<T = any>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    this.setSync(key, value, ttlSeconds);
  }

  public async del(key: string): Promise<void> {
    this.delSync(key);
  }

  public async delPattern(pattern: string): Promise<number> {
    return this.delPatternSync(pattern);
  }

  public async clear(): Promise<void> {
    this.store.clear();
  }

  public stats(): CacheStats {
    this.purgeExpired();
    return {
      hits: this.hits,
      misses: this.misses,
      keys: this.store.size,
      provider: this.provider
    };
  }

  private evictLru(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.store.entries()) {
      if (entry.lastAccessed < oldestTime) {
        oldestTime = entry.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.store.delete(oldestKey);
    }
  }

  private purgeExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt !== null && now > entry.expiresAt) {
        this.store.delete(key);
      }
    }
  }
}
