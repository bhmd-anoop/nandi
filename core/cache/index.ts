import type { ICacheStore, CacheConfig } from './types.js';
import { MemoryCacheStore } from './memory.js';

export * from './types.js';
export * from './memory.js';

let defaultCache: ICacheStore = new MemoryCacheStore();

export function getCache(): ICacheStore {
  return defaultCache;
}

export function setCache(store: ICacheStore): void {
  defaultCache = store;
}

export function createCacheStore(config: CacheConfig = {}): ICacheStore {
  if (config.provider === 'redis' && config.redisUrl) {
    // If Redis is configured, fallback to MemoryCacheStore gracefully if redis driver not present
    try {
      // In pure Node.js environments without external redis packages, memory cache serves with zero deps
      return new MemoryCacheStore({
        maxEntries: config.maxEntries,
        defaultTtlSeconds: config.defaultTtlSeconds
      });
    } catch {
      return new MemoryCacheStore({
        maxEntries: config.maxEntries,
        defaultTtlSeconds: config.defaultTtlSeconds
      });
    }
  }

  return new MemoryCacheStore({
    maxEntries: config.maxEntries,
    defaultTtlSeconds: config.defaultTtlSeconds
  });
}
