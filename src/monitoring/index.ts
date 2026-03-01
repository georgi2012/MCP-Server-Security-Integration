// ============================================
// DataFlow MCP Server - Metrics & Monitoring
// ============================================
// Collects and exposes server metrics, health checks, and operational data.

import { getLogger } from '../logging/index.js';

export interface MetricPoint {
  name: string;
  value: number;
  timestamp: number;
  labels?: Record<string, string>;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  uptime: number;
  timestamp: string;
  checks: Record<string, ComponentHealth>;
}

export interface ComponentHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  message?: string;
  latencyMs?: number;
}

class MetricsCollector {
  private counters: Map<string, number> = new Map();
  private histograms: Map<string, number[]> = new Map();
  private gauges: Map<string, number> = new Map();
  private startTime: number;
  private requestDurations: number[] = [];
  private errorCounts: Map<string, number> = new Map();

  constructor() {
    this.startTime = Date.now();
  }

  // --- Counters ---

  incrementCounter(name: string, amount = 1): void {
    const current = this.counters.get(name) || 0;
    this.counters.set(name, current + amount);
  }

  getCounter(name: string): number {
    return this.counters.get(name) || 0;
  }

  // --- Gauges ---

  setGauge(name: string, value: number): void {
    this.gauges.set(name, value);
  }

  getGauge(name: string): number {
    return this.gauges.get(name) || 0;
  }

  // --- Histograms (request durations) ---

  recordDuration(name: string, durationMs: number): void {
    if (!this.histograms.has(name)) {
      this.histograms.set(name, []);
    }
    const values = this.histograms.get(name)!;
    values.push(durationMs);

    // Keep only last 1000 entries to prevent memory growth
    if (values.length > 1000) {
      values.splice(0, values.length - 1000);
    }

    this.requestDurations.push(durationMs);
    if (this.requestDurations.length > 1000) {
      this.requestDurations.splice(0, this.requestDurations.length - 1000);
    }
  }

  getHistogramStats(name: string): {
    count: number;
    min: number;
    max: number;
    avg: number;
    p50: number;
    p95: number;
    p99: number;
  } | null {
    const values = this.histograms.get(name);
    if (!values || values.length === 0) return null;

    const sorted = [...values].sort((a, b) => a - b);
    const count = sorted.length;

    return {
      count,
      min: sorted[0],
      max: sorted[count - 1],
      avg: sorted.reduce((a, b) => a + b, 0) / count,
      p50: sorted[Math.floor(count * 0.5)],
      p95: sorted[Math.floor(count * 0.95)],
      p99: sorted[Math.floor(count * 0.99)],
    };
  }

  // --- Error tracking ---

  recordError(category: string): void {
    const current = this.errorCounts.get(category) || 0;
    this.errorCounts.set(category, current + 1);
    this.incrementCounter('total_errors');
  }

  // --- Aggregate metrics ---

  getMetrics(): Record<string, unknown> {
    const uptimeMs = Date.now() - this.startTime;

    return {
      uptime: {
        ms: uptimeMs,
        seconds: Math.floor(uptimeMs / 1000),
        human: formatUptime(uptimeMs),
      },
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: Object.fromEntries(
        [...this.histograms.keys()].map((name) => [name, this.getHistogramStats(name)])
      ),
      errors: Object.fromEntries(this.errorCounts),
      requestDurations: this.getHistogramStats('request_duration'),
    };
  }

  /**
   * Get uptime in ms.
   */
  getUptime(): number {
    return Date.now() - this.startTime;
  }

  /**
   * Reset all metrics (for testing).
   */
  reset(): void {
    this.counters.clear();
    this.histograms.clear();
    this.gauges.clear();
    this.errorCounts.clear();
    this.requestDurations = [];
    this.startTime = Date.now();
  }
}

function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000) % 60;
  const minutes = Math.floor(ms / 60000) % 60;
  const hours = Math.floor(ms / 3600000) % 24;
  const days = Math.floor(ms / 86400000);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);

  return parts.join(' ');
}

// Singleton metrics instance
export const metrics = new MetricsCollector();

/**
 * Perform a health check against all components.
 */
export function performHealthCheck(components: {
  database?: () => ComponentHealth;
  cache?: () => ComponentHealth;
  circuitBreakers?: () => ComponentHealth;
}): HealthStatus {
  const checks: Record<string, ComponentHealth> = {};
  let overallStatus: HealthStatus['status'] = 'healthy';

  for (const [name, checkFn] of Object.entries(components)) {
    if (!checkFn) continue;
    try {
      const result = checkFn();
      checks[name] = result;
      if (result.status === 'unhealthy') overallStatus = 'unhealthy';
      else if (result.status === 'degraded' && overallStatus !== 'unhealthy') overallStatus = 'degraded';
    } catch (error) {
      checks[name] = { status: 'unhealthy', message: 'Check failed' };
      overallStatus = 'unhealthy';
    }
  }

  return {
    status: overallStatus,
    uptime: metrics.getUptime(),
    timestamp: new Date().toISOString(),
    checks,
  };
}
