// ============================================
// Unit Tests - Circuit Breaker
// ============================================

import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestEnv } from '../helpers.js';
import { CircuitBreaker, CircuitState, CircuitBreakerError } from '../../src/resilience/circuitBreaker.js';

beforeAll(() => {
  setupTestEnv();
});

describe('CircuitBreaker', () => {
  it('should execute successfully in CLOSED state', async () => {
    const cb = new CircuitBreaker({ name: 'test', threshold: 3, timeoutMs: 5000, resetMs: 1000 });
    const result = await cb.execute(async () => 'success');
    expect(result).toBe('success');
    expect(cb.getStatus().state).toBe(CircuitState.CLOSED);
  });

  it('should open after reaching failure threshold', async () => {
    const cb = new CircuitBreaker({ name: 'test-open', threshold: 2, timeoutMs: 5000, resetMs: 60000 });

    // Cause 2 failures (threshold = 2)
    await expect(cb.execute(async () => { throw new Error('fail1'); })).rejects.toThrow('fail1');
    await expect(cb.execute(async () => { throw new Error('fail2'); })).rejects.toThrow('fail2');

    // Should be open now
    expect(cb.getStatus().state).toBe(CircuitState.OPEN);

    // Should reject immediately
    await expect(cb.execute(async () => 'should not run')).rejects.toThrow(CircuitBreakerError);
  });

  it('should transition to HALF_OPEN after reset time', async () => {
    const cb = new CircuitBreaker({ name: 'test-halfopen', threshold: 1, timeoutMs: 5000, resetMs: 50 });

    // Cause 1 failure
    await expect(cb.execute(async () => { throw new Error('fail'); })).rejects.toThrow();
    expect(cb.getStatus().state).toBe(CircuitState.OPEN);

    // Wait for reset period
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Should move to half-open and execute
    const result = await cb.execute(async () => 'recovered');
    expect(result).toBe('recovered');
  });

  it('should reset via reset()', async () => {
    const cb = new CircuitBreaker({ name: 'test-reset', threshold: 1, timeoutMs: 5000, resetMs: 60000 });

    await expect(cb.execute(async () => { throw new Error('fail'); })).rejects.toThrow();
    expect(cb.getStatus().state).toBe(CircuitState.OPEN);

    cb.reset();
    expect(cb.getStatus().state).toBe(CircuitState.CLOSED);

    const result = await cb.execute(async () => 'after reset');
    expect(result).toBe('after reset');
  });

  it('should report status correctly', () => {
    const cb = new CircuitBreaker({ name: 'test-status', threshold: 5 });
    const status = cb.getStatus();
    expect(status.name).toBe('test-status');
    expect(status.state).toBe(CircuitState.CLOSED);
    expect(status.failureCount).toBe(0);
    expect(status.threshold).toBe(5);
  });
});
