// ============================================
// Unit Tests - Rate Limiter
// ============================================

import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestEnv } from '../helpers.js';
import { RateLimiter } from '../../src/security/rateLimiter.js';

beforeAll(() => {
  setupTestEnv();
});

describe('RateLimiter', () => {
  it('should allow requests within limit', () => {
    const limiter = new RateLimiter(5, 60000);
    const result = limiter.consume('user1');
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBeLessThanOrEqual(5);
    limiter.destroy();
  });

  it('should deny requests when limit exceeded', () => {
    const limiter = new RateLimiter(3, 60000);
    limiter.consume('user2'); // 1
    limiter.consume('user2'); // 2
    limiter.consume('user2'); // 3
    const result = limiter.consume('user2'); // should be denied
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    limiter.destroy();
  });

  it('should track separate buckets per user', () => {
    const limiter = new RateLimiter(2, 60000);
    limiter.consume('userA');
    limiter.consume('userA');
    const resultA = limiter.consume('userA'); // denied
    const resultB = limiter.consume('userB'); // allowed (different user)
    expect(resultA.allowed).toBe(false);
    expect(resultB.allowed).toBe(true);
    limiter.destroy();
  });

  it('should report stats', () => {
    const limiter = new RateLimiter(10, 60000);
    limiter.consume('stats_user');
    const stats = limiter.getStats();
    expect(stats.activeKeys).toBe(1);
    expect(stats.maxTokens).toBe(10);
    limiter.destroy();
  });
});
