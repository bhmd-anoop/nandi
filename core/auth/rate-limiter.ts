/**
 * Sliding-Window In-Memory Rate Limiter & Brute-Force Defense Guard
 * Zero external dependencies.
 */

interface RateBucket {
  timestamps: number[];
}

export class RateLimiter {
  private buckets = new Map<string, RateBucket>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(private defaultLimit: number = 60, private defaultWindowMs: number = 60_000) {
    // Periodically clean up old entries to prevent memory leaks
    this.cleanupInterval = setInterval(() => this.cleanup(), 60_000);
    if (this.cleanupInterval.unref) {
      this.cleanupInterval.unref(); // Don't prevent process from exiting
    }
  }

  public check(
    key: string,
    limit: number = this.defaultLimit,
    windowMs: number = this.defaultWindowMs
  ): { allowed: boolean; remaining: number; resetMs: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    }

    // Keep only timestamps within the sliding window
    const windowStart = now - windowMs;
    bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

    if (bucket.timestamps.length >= limit) {
      const oldest = bucket.timestamps[0];
      const resetMs = Math.max(0, oldest + windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        resetMs
      };
    }

    bucket.timestamps.push(now);
    return {
      allowed: true,
      remaining: limit - bucket.timestamps.length,
      resetMs: windowMs
    };
  }

  public reset(key: string): void {
    this.buckets.delete(key);
  }

  public destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.buckets.clear();
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, bucket] of this.buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > now - this.defaultWindowMs);
      if (bucket.timestamps.length === 0) {
        this.buckets.delete(key);
      }
    }
  }
}
