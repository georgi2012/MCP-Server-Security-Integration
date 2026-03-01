// ============================================
// DataFlow MCP Server - Create Ticket Tool
// ============================================

import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDatabase, runInTransaction, recordAudit } from '../database/index.js';
import { AuthContext, checkToolPermission } from '../security/auth.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';
import { invalidateTicketCache } from '../resources/tickets.js';

// Input validation schema
export const CreateTicketSchema = z.object({
  customerId: z.string().min(1, 'Customer ID is required'),
  orderId: z.string().optional(),
  subject: z.string().min(1, 'Subject is required').max(200, 'Subject too long'),
  description: z.string().min(1, 'Description is required').max(5000, 'Description too long'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
});

export type CreateTicketInput = z.infer<typeof CreateTicketSchema>;

export interface CreateTicketResult {
  success: boolean;
  ticketId?: string;
  message: string;
}

/**
 * Create a new support ticket with full validation and audit logging.
 */
export function createTicket(auth: AuthContext, input: CreateTicketInput): CreateTicketResult {
  const logger = getLogger();
  const start = Date.now();

  // Permission check
  if (!checkToolPermission(auth, 'create_ticket')) {
    metrics.recordError('permission_denied');
    return { success: false, message: 'Permission denied: cannot create tickets' };
  }

  // Validate input
  const parsed = CreateTicketSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.errors.map((e) => e.message).join(', ');
    logger.warn({ errors, userId: auth.userId }, 'Invalid ticket creation input');
    metrics.recordError('validation_error');
    return { success: false, message: `Validation failed: ${errors}` };
  }

  const validInput = parsed.data;

  try {
    const ticketId = `tkt_${uuidv4().slice(0, 8)}`;

    runInTransaction((db) => {
      // Verify customer exists
      const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(validInput.customerId);
      if (!customer) {
        throw new Error(`Customer ${validInput.customerId} not found`);
      }

      // Verify order exists if provided
      if (validInput.orderId) {
        const order = db.prepare('SELECT id FROM orders WHERE id = ?').get(validInput.orderId);
        if (!order) {
          throw new Error(`Order ${validInput.orderId} not found`);
        }
      }

      // Insert ticket
      db.prepare(`
        INSERT INTO support_tickets (id, customer_id, order_id, subject, description, priority, status)
        VALUES (?, ?, ?, ?, ?, ?, 'open')
      `).run(
        ticketId,
        validInput.customerId,
        validInput.orderId || null,
        validInput.subject,
        validInput.description,
        validInput.priority,
      );
    });

    // Invalidate cache
    invalidateTicketCache();

    // Audit log
    const duration = Date.now() - start;
    recordAudit({
      action: 'tool:create_ticket',
      userId: auth.userId,
      role: auth.role,
      tool: 'create_ticket',
      params: { customerId: validInput.customerId, subject: validInput.subject, priority: validInput.priority },
      result: 'success',
      details: `Created ticket ${ticketId}`,
      durationMs: duration,
    });

    logAudit({
      timestamp: new Date().toISOString(),
      action: 'tool:create_ticket',
      userId: auth.userId,
      role: auth.role,
      tool: 'create_ticket',
      params: { customerId: validInput.customerId, subject: validInput.subject },
      result: 'success',
      details: `Created ticket ${ticketId}`,
      duration,
    });

    metrics.incrementCounter('tool_executions');
    metrics.recordDuration('tool_create_ticket', duration);

    logger.info({ ticketId, customerId: validInput.customerId, userId: auth.userId }, 'Ticket created successfully');

    return { success: true, ticketId, message: `Support ticket ${ticketId} created successfully` };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    logger.error({ error: errorMsg, userId: auth.userId }, 'Failed to create ticket');

    recordAudit({
      action: 'tool:create_ticket',
      userId: auth.userId,
      role: auth.role,
      tool: 'create_ticket',
      params: { customerId: validInput.customerId },
      result: 'failure',
      details: errorMsg,
      durationMs: Date.now() - start,
    });

    metrics.recordError('tool_create_ticket');
    return { success: false, message: `Failed to create ticket: ${errorMsg}` };
  }
}
