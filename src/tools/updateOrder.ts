// ============================================
// DataFlow MCP Server - Update Order Status Tool
// ============================================

import { z } from 'zod';
import { getDatabase, runInTransaction, recordAudit } from '../database/index.js';
import { AuthContext, checkToolPermission } from '../security/auth.js';
import { getLogger, logAudit } from '../logging/index.js';
import { metrics } from '../monitoring/index.js';
import { invalidateOrderCache } from '../resources/orders.js';

// Valid status transitions
const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
};

// Input validation schema
export const UpdateOrderStatusSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  newStatus: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']),
  trackingNumber: z.string().optional(),
  reason: z.string().max(500).optional(),
});

export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusSchema>;

export interface UpdateOrderResult {
  success: boolean;
  message: string;
  previousStatus?: string;
  newStatus?: string;
}

/**
 * Update the status of an order with validation, state machine checks, and audit logging.
 */
export function updateOrderStatus(auth: AuthContext, input: UpdateOrderStatusInput): UpdateOrderResult {
  const logger = getLogger();
  const start = Date.now();

  // Permission check
  if (!checkToolPermission(auth, 'update_order_status')) {
    metrics.recordError('permission_denied');
    return { success: false, message: 'Permission denied: cannot update order status' };
  }

  // Validate input
  const parsed = UpdateOrderStatusSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.errors.map((e: { message: string }) => e.message).join(', ');
    logger.warn({ errors, userId: auth.userId }, 'Invalid order status update input');
    metrics.recordError('validation_error');
    return { success: false, message: `Validation failed: ${errors}` };
  }

  const validInput = parsed.data;

  try {
    let previousStatus = '';

    runInTransaction((db) => {
      // Get current order
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(validInput.orderId) as
        | { id: string; status: string }
        | undefined;

      if (!order) {
        throw new Error(`Order ${validInput.orderId} not found`);
      }

      previousStatus = order.status;

      // Validate state transition
      const allowedTransitions = VALID_TRANSITIONS[previousStatus] || [];
      if (!allowedTransitions.includes(validInput.newStatus)) {
        throw new Error(
          `Invalid status transition: ${previousStatus} → ${validInput.newStatus}. ` +
          `Allowed: ${allowedTransitions.join(', ') || 'none'}`
        );
      }

      // Update order
      const updateFields: string[] = ['status = ?', "updated_at = datetime('now')"];
      const updateParams: unknown[] = [validInput.newStatus];

      if (validInput.trackingNumber && validInput.newStatus === 'shipped') {
        updateFields.push('tracking_number = ?');
        updateParams.push(validInput.trackingNumber);
      }

      updateParams.push(validInput.orderId);

      db.prepare(
        `UPDATE orders SET ${updateFields.join(', ')} WHERE id = ?`
      ).run(...updateParams);
    });

    // Invalidate cache
    invalidateOrderCache();

    const duration = Date.now() - start;
    recordAudit({
      action: 'tool:update_order_status',
      userId: auth.userId,
      role: auth.role,
      tool: 'update_order_status',
      params: { orderId: validInput.orderId, from: previousStatus, to: validInput.newStatus },
      result: 'success',
      details: `Order ${validInput.orderId}: ${previousStatus} → ${validInput.newStatus}`,
      durationMs: duration,
    });

    logAudit({
      timestamp: new Date().toISOString(),
      action: 'tool:update_order_status',
      userId: auth.userId,
      role: auth.role,
      tool: 'update_order_status',
      params: { orderId: validInput.orderId, from: previousStatus, to: validInput.newStatus },
      result: 'success',
      duration,
    });

    metrics.incrementCounter('tool_executions');
    metrics.recordDuration('tool_update_order_status', duration);

    logger.info(
      { orderId: validInput.orderId, from: previousStatus, to: validInput.newStatus, userId: auth.userId },
      'Order status updated'
    );

    return {
      success: true,
      message: `Order ${validInput.orderId} status updated: ${previousStatus} → ${validInput.newStatus}`,
      previousStatus,
      newStatus: validInput.newStatus,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    logger.error({ error: errorMsg, userId: auth.userId }, 'Failed to update order status');

    recordAudit({
      action: 'tool:update_order_status',
      userId: auth.userId,
      role: auth.role,
      tool: 'update_order_status',
      params: { orderId: validInput.orderId, newStatus: validInput.newStatus },
      result: 'failure',
      details: errorMsg,
      durationMs: Date.now() - start,
    });

    metrics.recordError('tool_update_order_status');
    return { success: false, message: `Failed to update order: ${errorMsg}` };
  }
}
