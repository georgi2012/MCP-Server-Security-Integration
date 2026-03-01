// ============================================
// DataFlow MCP Server - In-Memory Cache (LRU)
// ============================================
// Intelligent caching with TTL, LRU eviction, and cache stats.

import { getConfig } from '../config/index.js';
import { getLogger } from '../logging/index.js';

interface CacheEntry<T> {
  value: T;
  createdAt: number;
  lastAccessed: number;
  hits: number;
}

export class Cache<T = unknown> {
  private store: Map<string, CacheEntry<T>> = new Map();
  private ttlMs: number;
  private maxEntries: number;
  private totalHits = 0;
  private totalMisses = 0;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;
  private accessCounter = 0;

  constructor(ttlSeconds?: number, maxEntries?: number) {
    const config = getConfig();
    this.ttlMs = (ttlSeconds ?? config.cache.ttlSeconds) * 1000;
    this.maxEntries = maxEntries ?? config.cache.maxEntries;

    // Periodic cleanup of expired entries
    this.cleanupInterval = setInterval(() => this.evictExpired(), this.ttlMs);
  }

  /**
   * Get a value from cache. Returns undefined on miss.
   */
  get(key: string): T | undefined {
    const entry = this.store.get(key);

    if (!entry) {
      this.totalMisses++;
      return undefined;
    }

    // Check TTL
    if (Date.now() - entry.createdAt > this.ttlMs) {
      this.store.delete(key);
      this.totalMisses++;
      return undefined;
    }

    entry.lastAccessed = ++this.accessCounter;
    entry.hits++;
    this.totalHits++;
    return entry.value;
  }

  /**
   * Set a value in cache.
   */
  set(key: string, value: T): void {
    // Evict if at capacity (LRU)
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      this.evictLRU();
    }

    this.store.set(key, {
      value,
      createdAt: Date.now(),
      lastAccessed: ++this.accessCounter,
      hits: 0,
    });
  }

  /**
   * Invalidate a specific key.
   */
  invalidate(key: string): boolean {
    return this.store.delete(key);
  }

  /**
   * Invalidate all keys matching a prefix.
   */
  invalidateByPrefix(prefix: string): number {
    let count = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        count++;
      }
    }
    return count;
  }

  /**
   * Clear all cache entries.
   */
  clear(): void {
    this.store.clear();
  }

  /**
   * Get cache statistics for monitoring.
   */
  getStats(): {
    size: number;
    maxEntries: number;
    hits: number;
    misses: number;
    hitRate: number;
    ttlMs: number;
  } {
    const total = this.totalHits + this.totalMisses;
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.totalHits,
      misses: this.totalMisses,
      hitRate: total > 0 ? this.totalHits / total : 0,
      ttlMs: this.ttlMs,
    };
  }

  /**
   * Evict the least recently used entry.
   */
  private evictLRU(): void {
    let oldestKey: string | null = null;
    let oldestAccess = Infinity;

    for (const [key, entry] of this.store) {
      if (entry.lastAccessed < oldestAccess) {
        oldestAccess = entry.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.store.delete(oldestKey);
    }
  }

  /**
   * Remove expired entries.
   */
  private evictExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (now - entry.createdAt > this.ttlMs) {
        this.store.delete(key);
      }
    }
  }

  /**
   * Shutdown cleanup interval.
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.store.clear();
  }
}
