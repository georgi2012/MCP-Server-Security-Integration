// ============================================
// Unit Tests - Metrics & Monitoring
// ============================================

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { setupTestEnv } from '../helpers.js';
import { metrics, performHealthCheck } from '../../src/monitoring/index.js';

beforeAll(() => {
  setupTestEnv();
});

beforeEach(() => {
  metrics.reset();
});

describe('Metrics', () => {
  it('should increment counters', () => {
    metrics.incrementCounter('test_counter');
    metrics.incrementCounter('test_counter');
    metrics.incrementCounter('test_counter', 3);
    expect(metrics.getCounter('test_counter')).toBe(5);
  });

  it('should set and get gauges', () => {
    metrics.setGauge('active_connections', 42);
    expect(metrics.getGauge('active_connections')).toBe(42);
  });

  it('should record and compute histogram stats', () => {
    metrics.recordDuration('test_latency', 10);
    metrics.recordDuration('test_latency', 20);
    metrics.recordDuration('test_latency', 30);
    metrics.recordDuration('test_latency', 40);
    metrics.recordDuration('test_latency', 50);

    const stats = metrics.getHistogramStats('test_latency');
    expect(stats).not.toBeNull();
    expect(stats!.count).toBe(5);
    expect(stats!.min).toBe(10);
    expect(stats!.max).toBe(50);
    expect(stats!.avg).toBe(30);
  });

  it('should track errors', () => {
    metrics.recordError('db_error');
    metrics.recordError('db_error');
    metrics.recordError('auth_error');
    expect(metrics.getCounter('total_errors')).toBe(3);
  });

  it('should return comprehensive metrics', () => {
    metrics.incrementCounter('requests');
    metrics.setGauge('queue_size', 5);
    metrics.recordDuration('req_time', 100);

    const all = metrics.getMetrics();
    expect(all.uptime).toBeDefined();
    expect(all.counters).toBeDefined();
    expect(all.gauges).toBeDefined();
  });

  it('should track uptime', () => {
    const uptime = metrics.getUptime();
    expect(uptime).toBeGreaterThanOrEqual(0);
  });
});

describe('Health Check', () => {
  it('should report healthy when all checks pass', () => {
    const health = performHealthCheck({
      database: () => ({ status: 'healthy', latencyMs: 1 }),
      cache: () => ({ status: 'healthy', message: '50 entries' }),
    });
    expect(health.status).toBe('healthy');
    expect(health.checks.database.status).toBe('healthy');
  });

  it('should report degraded when a component is degraded', () => {
    const health = performHealthCheck({
      database: () => ({ status: 'healthy' }),
      cache: () => ({ status: 'degraded', message: 'High miss rate' }),
    });
    expect(health.status).toBe('degraded');
  });

  it('should report unhealthy when a component fails', () => {
    const health = performHealthCheck({
      database: () => ({ status: 'unhealthy', message: 'Connection refused' }),
      cache: () => ({ status: 'healthy' }),
    });
    expect(health.status).toBe('unhealthy');
  });

  it('should handle check exceptions gracefully', () => {
    const health = performHealthCheck({
      database: () => { throw new Error('DB crashed'); },
    });
    expect(health.status).toBe('unhealthy');
    expect(health.checks.database.status).toBe('unhealthy');
  });
});
