// ============================================
// DataFlow MCP Server - Rate Limiter
// ============================================
// Token bucket rate limiting to prevent abuse.

import { getConfig } from '../config/index.js';
import { getLogger } from '../logging/index.js';

interface RateLimitEntry {
  tokens: number;
  lastRefill: number;
}

export class RateLimiter {
  private buckets: Map<string, RateLimitEntry> = new Map();
  private maxTokens: number;
  private windowMs: number;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(maxTokens?: number, windowMs?: number) {
    const config = getConfig();
    this.maxTokens = maxTokens ?? config.security.rateLimit.maxRequests;
    this.windowMs = windowMs ?? config.security.rateLimit.windowMs;

    // Periodic cleanup of stale entries
    this.cleanupInterval = setInterval(() => this.cleanup(), this.windowMs * 2);
  }

  /**
   * Check if a request is allowed for the given key.
   * Returns { allowed, remaining, resetMs }.
   */
  consume(key: string): { allowed: boolean; remaining: number; resetMs: number } {
    const now = Date.now();
    let entry = this.buckets.get(key);

    if (!entry) {
      entry = { tokens: this.maxTokens, lastRefill: now };
      this.buckets.set(key, entry);
    }

    // Refill tokens based on elapsed time
    const elapsed = now - entry.lastRefill;
    const refillRate = this.maxTokens / this.windowMs;
    const tokensToAdd = elapsed * refillRate;
    entry.tokens = Math.min(this.maxTokens, entry.tokens + tokensToAdd);
    entry.lastRefill = now;

    if (entry.tokens >= 1) {
      entry.tokens -= 1;
      return {
        allowed: true,
        remaining: Math.floor(entry.tokens),
        resetMs: Math.ceil((this.maxTokens - entry.tokens) / refillRate),
      };
    }

    const logger = getLogger();
    logger.warn({ key }, 'Rate limit exceeded');

    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.ceil((1 - entry.tokens) / refillRate),
    };
  }

  /**
   * Remove stale entries to prevent memory leaks.
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.buckets) {
      if (now - entry.lastRefill > this.windowMs * 2) {
        this.buckets.delete(key);
      }
    }
  }

  /**
   * Shutdown the rate limiter.
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.buckets.clear();
  }

  /**
   * Get current stats for monitoring.
   */
  getStats(): { activeKeys: number; maxTokens: number; windowMs: number } {
    return {
      activeKeys: this.buckets.size,
      maxTokens: this.maxTokens,
      windowMs: this.windowMs,
    };
  }
}
