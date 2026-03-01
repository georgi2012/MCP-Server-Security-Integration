// ============================================
// DataFlow MCP Server - Product Resource
// ============================================

import { getDatabase } from '../database/index.js';
import { AuthContext, checkResourcePermission } from '../security/auth.js';
import { Cache } from '../cache/index.js';
import { logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';

const cache = new Cache<Record<string, unknown>[]>(300); // 5 min TTL for products

export interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
  stock: number;
  created_at: string;
  updated_at: string;
}

/**
 * List products, optionally filtered by category.
 */
export function listProducts(auth: AuthContext, category?: string): Record<string, unknown>[] {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'product', 'list')) {
    throw new Error('Permission denied: cannot list products');
  }

  const cacheKey = `products:list:${category || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    metrics.incrementCounter('cache_hits');
    return cached;
  }

  metrics.incrementCounter('cache_misses');

  const db = getDatabase();
  let rows: Product[];

  if (category) {
    rows = db.prepare('SELECT * FROM products WHERE category = ? ORDER BY name').all(category) as Product[];
  } else {
    rows = db.prepare('SELECT * FROM products ORDER BY name').all() as Product[];
  }

  const result = rows.map((row) => row as unknown as Record<string, unknown>);
  cache.set(cacheKey, result);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_product_list', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:list',
    userId: auth.userId,
    role: auth.role,
    resource: 'product',
    result: 'success',
    duration: Date.now() - start,
  });

  return result;
}

/**
 * Get a single product by ID.
 */
export function getProduct(auth: AuthContext, productId: string): Record<string, unknown> | null {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'product', 'read')) {
    throw new Error('Permission denied: cannot read product');
  }

  const cacheKey = `product:${productId}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.length > 0) {
    metrics.incrementCounter('cache_hits');
    return cached[0];
  }

  const db = getDatabase();
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as Product | undefined;

  if (!row) return null;

  const result = row as unknown as Record<string, unknown>;
  cache.set(cacheKey, [result]);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_product_read', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:read',
    userId: auth.userId,
    role: auth.role,
    resource: `product/${productId}`,
    result: 'success',
    duration: Date.now() - start,
  });

  return result;
}

export function invalidateProductCache(): void {
  cache.invalidateByPrefix('product');
}
