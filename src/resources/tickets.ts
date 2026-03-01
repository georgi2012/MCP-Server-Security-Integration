// ============================================
// DataFlow MCP Server - Support Ticket Resource
// ============================================

import { getDatabase } from '../database/index.js';
import { AuthContext, checkResourcePermission, filterSensitiveData } from '../security/auth.js';
import { Cache } from '../cache/index.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';

const cache = new Cache<Record<string, unknown>[]>(60); // 1 min TTL for tickets

export interface SupportTicket {
  id: string;
  customer_id: string;
  order_id: string | null;
  subject: string;
  description: string;
  status: string;
  priority: string;
  assigned_to: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * List support tickets, optionally filtered by customer or status.
 */
export function listTickets(
  auth: AuthContext,
  filters?: { customerId?: string; status?: string },
): Record<string, unknown>[] {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'support-ticket', 'list')) {
    throw new Error('Permission denied: cannot list support tickets');
  }

  const cacheKey = `tickets:list:${auth.role}:${filters?.customerId || 'all'}:${filters?.status || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    metrics.incrementCounter('cache_hits');
    return cached;
  }

  metrics.incrementCounter('cache_misses');

  const db = getDatabase();
  let query = 'SELECT * FROM support_tickets WHERE 1=1';
  const params: unknown[] = [];

  if (filters?.customerId) {
    query += ' AND customer_id = ?';
    params.push(filters.customerId);
  }

  if (filters?.status) {
    query += ' AND status = ?';
    params.push(filters.status);
  }

  query += ' ORDER BY created_at DESC';

  const rows = db.prepare(query).all(...params) as SupportTicket[];
  const result = rows.map((row) => row as unknown as Record<string, unknown>);

  cache.set(cacheKey, result);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_ticket_list', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:list',
    userId: auth.userId,
    role: auth.role,
    resource: 'support-ticket',
    result: 'success',
    duration: Date.now() - start,
  });

  return result;
}

/**
 * Get a single ticket by ID.
 */
export function getTicket(auth: AuthContext, ticketId: string): Record<string, unknown> | null {
  const start = Date.now();

  if (!checkResourcePermission(auth, 'support-ticket', 'read')) {
    throw new Error('Permission denied: cannot read support ticket');
  }

  const cacheKey = `ticket:${ticketId}:${auth.role}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.length > 0) {
    metrics.incrementCounter('cache_hits');
    return cached[0];
  }

  const db = getDatabase();
  const row = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(ticketId) as SupportTicket | undefined;

  if (!row) return null;

  const result = row as unknown as Record<string, unknown>;
  cache.set(cacheKey, [result]);
  metrics.incrementCounter('resource_requests');
  metrics.recordDuration('resource_ticket_read', Date.now() - start);

  logAudit({
    timestamp: new Date().toISOString(),
    action: 'resource:read',
    userId: auth.userId,
    role: auth.role,
    resource: `support-ticket/${ticketId}`,
    result: 'success',
    duration: Date.now() - start,
  });

  return result;
}

export function invalidateTicketCache(): void {
  cache.invalidateByPrefix('ticket');
}
