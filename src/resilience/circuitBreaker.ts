// ============================================
// DataFlow MCP Server - Circuit Breaker
// ============================================
// Prevents cascading failures with configurable thresholds.

import { getConfig } from '../config/index.js';
import { getLogger } from '../logging/index.js';

export enum CircuitState {
  CLOSED = 'CLOSED',       // Normal operation
  OPEN = 'OPEN',           // Failing, rejecting calls
  HALF_OPEN = 'HALF_OPEN', // Testing if service recovered
}

interface CircuitBreakerOptions {
  name: string;
  threshold?: number;
  timeoutMs?: number;
  resetMs?: number;
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount = 0;
  private lastFailureTime = 0;
  private successCount = 0;
  private readonly name: string;
  private readonly threshold: number;
  private readonly timeoutMs: number;
  private readonly resetMs: number;

  constructor(options: CircuitBreakerOptions) {
    const config = getConfig();
    this.name = options.name;
    this.threshold = options.threshold ?? config.circuitBreaker.threshold;
    this.timeoutMs = options.timeoutMs ?? config.circuitBreaker.timeoutMs;
    this.resetMs = options.resetMs ?? config.circuitBreaker.resetMs;
  }

  /**
   * Execute a function with circuit breaker protection.
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const logger = getLogger();

    if (this.state === CircuitState.OPEN) {
      // Check if enough time has passed to try again
      if (Date.now() - this.lastFailureTime >= this.resetMs) {
        logger.info({ circuit: this.name }, 'Circuit breaker moving to HALF_OPEN');
        this.state = CircuitState.HALF_OPEN;
      } else {
        logger.warn({ circuit: this.name }, 'Circuit breaker is OPEN, rejecting request');
        throw new CircuitBreakerError(
          `Circuit breaker "${this.name}" is open. Service unavailable.`
        );
      }
    }

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`Timeout after ${this.timeoutMs}ms`)), this.timeoutMs);
      });

      const result = await Promise.race([fn(), timeoutPromise]);

      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    const logger = getLogger();

    if (this.state === CircuitState.HALF_OPEN) {
      this.successCount++;
      // Need 2 consecutive successes to close
      if (this.successCount >= 2) {
        logger.info({ circuit: this.name }, 'Circuit breaker CLOSED (recovered)');
        this.state = CircuitState.CLOSED;
        this.failureCount = 0;
        this.successCount = 0;
      }
    } else {
      this.failureCount = 0;
    }
  }

  private onFailure(): void {
    const logger = getLogger();
    this.failureCount++;
    this.lastFailureTime = Date.now();
    this.successCount = 0;

    if (this.failureCount >= this.threshold) {
      logger.error(
        { circuit: this.name, failures: this.failureCount },
        'Circuit breaker OPENED due to failures'
      );
      this.state = CircuitState.OPEN;
    }
  }

  /**
   * Get current circuit breaker status for monitoring.
   */
  getStatus(): {
    name: string;
    state: CircuitState;
    failureCount: number;
    threshold: number;
  } {
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      threshold: this.threshold,
    };
  }

  /**
   * Force-reset the circuit breaker.
   */
  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = 0;
  }
}

export class CircuitBreakerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CircuitBreakerError';
  }
}
