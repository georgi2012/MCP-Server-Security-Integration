// ============================================
// DataFlow MCP Server - Order Resource
// ============================================

import { getDatabase } from '../database/index.js';
import { AuthContext, checkResourcePermission, filterSensitiveData } from '../security/auth.js';
import { Cache } from '../cache/index.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';

const cache = new Cache<Record<string, unknown>[]>(120);

export interface Order {
  id: string;
  customer_id: string;
  status: string;
  total: number;
  items: string;
  shipping_address: string | null;
  tracking_number: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * List all orders, optionally filtered by customer ID.
 */
export function listOrders(auth: AuthContext, customerId?: string): Record<string, unknown>[] {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'order', 'list')) {
    throw new Error('Permission denied: cannot list orders');
  }

  const cacheKey = `orders:list:${auth.role}:${customerId || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    metrics.incrementCounter('cache_hits');
    return cached;
  }

  metrics.incrementCounter('cache_misses');

  const db = getDatabase();
  let rows: Order[];

  if (customerId) {
    rows = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC').all(customerId) as Order[];
  } else {
    rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Order[];
  }

  const filtered = rows.map((row) => {
    const obj = { ...row, items: JSON.parse(row.items) } as unknown as Record<string, unknown>;
    return filterSensitiveData(obj, auth);
  });

  cache.set(cacheKey, filtered);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_order_list', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:list',
    userId: auth.userId,
    role: auth.role,
    resource: customerId ? `order?customer=${customerId}` : 'order',
    result: 'success',
    duration: Date.now() - start,
  });

  return filtered;
}

/**
 * Get a single order by ID.
 */
export function getOrder(auth: AuthContext, orderId: string): Record<string, unknown> | null {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'order', 'read')) {
    throw new Error('Permission denied: cannot read order');
  }

  const cacheKey = `order:${orderId}:${auth.role}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.length > 0) {
    metrics.incrementCounter('cache_hits');
    return cached[0];
  }

  const db = getDatabase();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Order | undefined;

  if (!row) return null;

  const obj = { ...row, items: JSON.parse(row.items) } as unknown as Record<string, unknown>;
  const filtered = filterSensitiveData(obj, auth);

  cache.set(cacheKey, [filtered]);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_order_read', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:read',
    userId: auth.userId,
    role: auth.role,
    resource: `order/${orderId}`,
    result: 'success',
    duration: Date.now() - start,
  });

  return filtered;
}

export function invalidateOrderCache(): void {
  cache.invalidateByPrefix('order');
}
