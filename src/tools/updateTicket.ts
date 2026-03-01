// ============================================
// DataFlow MCP Server - Update Ticket Tool
// ============================================

import { z } from 'zod';
import { getDatabase, runInTransaction, recordAudit } from '../database/index.js';
import { AuthContext, checkToolPermission } from '../security/auth.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';
import { invalidateTicketCache } from '../resources/tickets.js';

// Valid ticket status transitions
const VALID_TRANSITIONS: Record<string, string[]> = {
  open: ['in_progress', 'closed'],
  in_progress: ['waiting_customer', 'resolved', 'closed'],
  waiting_customer: ['in_progress', 'resolved', 'closed'],
  resolved: ['closed', 'open'],
  closed: ['open'],
};

export const UpdateTicketSchema = z.object({
  ticketId: z.string().min(1, 'Ticket ID is required'),
  status: z.enum(['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  assignedTo: z.string().max(100).optional(),
  resolution: z.string().max(5000).optional(),
});

export type UpdateTicketInput = z.infer<typeof UpdateTicketSchema>;

export interface UpdateTicketResult {
  success: boolean;
  message: string;
}

/**
 * Update a support ticket's status, priority, assignment, or resolution.
 */
export function updateTicket(auth: AuthContext, input: UpdateTicketInput): UpdateTicketResult {
  const logger = getLogger();
  const start = Date.now();

  if (!checkToolPermission(auth, 'update_ticket')) {
    metrics.recordError('permission_denied');
    return { success: false, message: 'Permission denied: cannot update tickets' };
  }

  const parsed = UpdateTicketSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.errors.map((e: { message: string }) => e.message).join(', ');
    metrics.recordError('validation_error');
    return { success: false, message: `Validation failed: ${errors}` };
  }

  const validInput = parsed.data;

  try {
    runInTransaction((db) => {
      const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(validInput.ticketId) as
        | { id: string; status: string }
        | undefined;

      if (!ticket) {
        throw new Error(`Ticket ${validInput.ticketId} not found`);
      }

      // Validate status transition if status is being changed
      if (validInput.status) {
        const allowed = VALID_TRANSITIONS[ticket.status] || [];
        if (!allowed.includes(validInput.status)) {
          throw new Error(
            `Invalid status transition: ${ticket.status} → ${validInput.status}. ` +
            `Allowed: ${allowed.join(', ') || 'none'}`
          );
        }
      }

      const updates: string[] = ["updated_at = datetime('now')"];
      const params: unknown[] = [];

      if (validInput.status) {
        updates.push('status = ?');
        params.push(validInput.status);
      }
      if (validInput.priority) {
        updates.push('priority = ?');
        params.push(validInput.priority);
      }
      if (validInput.assignedTo !== undefined) {
        updates.push('assigned_to = ?');
        params.push(validInput.assignedTo || null);
      }
      if (validInput.resolution !== undefined) {
        updates.push('resolution = ?');
        params.push(validInput.resolution || null);
      }

      params.push(validInput.ticketId);

      db.prepare(`UPDATE support_tickets SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    });

    invalidateTicketCache();

    const duration = Date.now() - start;
    recordAudit({
      action: 'tool:update_ticket',
      userId: auth.userId,
      role: auth.role,
      tool: 'update_ticket',
      params: validInput as unknown as Record<string, unknown>,
      result: 'success',
      details: `Updated ticket ${validInput.ticketId}`,
      durationMs: duration,
    });

    logAudit({
      timestamp: new Date().toISOString(),
      action: 'tool:update_ticket',
      userId: auth.userId,
      role: auth.role,
      tool: 'update_ticket',
      params: validInput as unknown as Record<string, unknown>,
      result: 'success',
      duration,
    });

    metrics.incrementCounter('tool_executions');
    metrics.recordDuration('tool_update_ticket', duration);

    return { success: true, message: `Ticket ${validInput.ticketId} updated successfully` };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    logger.error({ error: errorMsg, userId: auth.userId }, 'Failed to update ticket');
    metrics.recordError('tool_update_ticket');
    return { success: false, message: `Failed to update ticket: ${errorMsg}` };
  }
}
