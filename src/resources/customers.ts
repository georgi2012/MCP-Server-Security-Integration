// ============================================
// DataFlow MCP Server - Customer Resource
// ============================================

import { getDatabase } from '../database/index.js';
import { AuthContext, checkResourcePermission, filterSensitiveData } from '../security/auth.js';
import { Cache } from '../cache/index.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';

const cache = new Cache<Record<string, unknown>[]>(120); // 2 min TTL for customers

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  tier: string;
  created_at: string;
  updated_at: string;
}

/**
 * List all customers (filtered by permissions).
 */
export function listCustomers(auth: AuthContext): Record<string, unknown>[] {
  const logger = getLogger();
  const start = Date.now();

  if (!checkResourcePermission(auth, 'customer', 'list')) {
    throw new PermissionError('Permission denied: cannot list customers');
  }

  const cacheKey = `customers:list:${auth.role}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    metrics.incrementCounter('cache_hits');
    metrics.recordDuration('resource_customer_list', Date.now() - start);
    return cached;
  }

  metrics.incrementCounter('cache_misses');

  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM customers ORDER BY name').all() as Customer[];

  const filtered = rows.map((row) => filterSensitiveData(row as unknown as Record<string, unknown>, auth));

  cache.set(cacheKey, filtered);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_customer_list', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:list',
    userId: auth.userId,
    role: auth.role,
    resource: 'customer',
    result: 'success',
    duration: Date.now() - start,
  });

  return filtered;
}

/**
 * Get a single customer by ID.
 */
export function getCustomer(auth: AuthContext, customerId: string): Record<string, unknown> | null {
  const logger = getLogger();
  const start = Date.now();

  if (!checkResourcePermission(auth, 'customer', 'read')) {
    throw new PermissionError('Permission denied: cannot read customer');
  }

  const cacheKey = `customer:${customerId}:${auth.role}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.length > 0) {
    metrics.incrementCounter('cache_hits');
    return cached[0];
  }

  metrics.incrementCounter('cache_misses');

  const db = getDatabase();
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Customer | undefined;

  if (!row) return null;

  const filtered = filterSensitiveData(row as unknown as Record<string, unknown>, auth);
  cache.set(cacheKey, [filtered]);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_customer_read', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:read',
    userId: auth.userId,
    role: auth.role,
    resource: `customer/${customerId}`,
    result: 'success',
    duration: Date.now() - start,
  });

  return filtered;
}

/**
 * Search customers by name or email.
 */
export function searchCustomers(
  auth: AuthContext,
  query: string,
): Record<string, unknown>[] {
  if (!checkResourcePermission(auth, 'customer', 'list')) {
    throw new PermissionError('Permission denied: cannot search customers');
  }

  const db = getDatabase();
  const rows = db.prepare(
    'SELECT * FROM customers WHERE name LIKE ? OR email LIKE ? ORDER BY name'
  ).all(`%${query}%`, `%${query}%`) as Customer[];

  return rows.map((row) => filterSensitiveData(row as unknown as Record<string, unknown>, auth));
}

export function invalidateCustomerCache(): void {
  cache.invalidateByPrefix('customer');
}

export class PermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionError';
  }
}
