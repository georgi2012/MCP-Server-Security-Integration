// ============================================
// Integration Tests - End-to-End Workflows
// ============================================
// Tests the complete workflow from authentication through resource access and tool execution.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestEnv, setupTestDatabase, teardownTestDatabase } from '../helpers.js';
import { authenticate } from '../../src/security/auth.js';
import { listCustomers, getCustomer, searchCustomers } from '../../src/resources/customers.js';
import { listOrders, getOrder } from '../../src/resources/orders.js';
import { listTickets, getTicket } from '../../src/resources/tickets.js';
import { listProducts } from '../../src/resources/products.js';
import { createTicket } from '../../src/tools/createTicket.js';
import { updateOrderStatus } from '../../src/tools/updateOrder.js';
import { updateTicket } from '../../src/tools/updateTicket.js';
import { RateLimiter } from '../../src/security/rateLimiter.js';
import { getDatabase } from '../../src/database/index.js';

beforeAll(() => {
  setupTestEnv();
  setupTestDatabase();
});

afterAll(() => {
  teardownTestDatabase();
});

describe('Integration: Customer Service Workflow', () => {
  it('should complete a full customer service interaction', () => {
    // Step 1: Authenticate as support agent
    const auth = authenticate('test_support_key')!;
    expect(auth).not.toBeNull();
    expect(auth.role).toBe('support');

    // Step 2: Search for customer by name
    const searchResults = searchCustomers(auth, 'Alice');
    expect(searchResults.length).toBe(1);
    const customerId = searchResults[0].id as string;
    expect(customerId).toBe('cust_001');

    // Step 3: View customer's orders
    const orders = listOrders(auth, customerId);
    expect(orders.length).toBeGreaterThan(0);

    // Step 4: Find the shipped order
    const shippedOrder = orders.find((o) => o.status === 'shipped');
    expect(shippedOrder).toBeDefined();

    // Step 5: Create a support ticket for the shipping issue
    const ticketResult = createTicket(auth, {
      customerId,
      orderId: shippedOrder!.id as string,
      subject: 'Delayed shipment inquiry',
      description: 'Customer reports package has not arrived after expected delivery date.',
      priority: 'high',
    });
    expect(ticketResult.success).toBe(true);
    expect(ticketResult.ticketId).toBeDefined();

    // Step 6: Verify the ticket was created
    const adminAuth = authenticate('test_admin_key')!;
    const ticket = getTicket(adminAuth, ticketResult.ticketId!);
    expect(ticket).not.toBeNull();
    expect(ticket!.status).toBe('open');
    expect(ticket!.priority).toBe('high');

    // Step 7: Update ticket status to in_progress
    const updateResult = updateTicket(auth, {
      ticketId: ticketResult.ticketId!,
      status: 'in_progress',
      assignedTo: 'agent_support',
    });
    expect(updateResult.success).toBe(true);

    // Step 8: Resolve the ticket with resolution notes
    const resolveResult = updateTicket(auth, {
      ticketId: ticketResult.ticketId!,
      status: 'resolved',
      resolution: 'Contacted carrier. Package was misrouted. New delivery ETA: 2 days.',
    });
    expect(resolveResult.success).toBe(true);
  });

  it('should enforce role-based access control end-to-end', () => {
    // Viewer can list but not read individual customers
    const viewerAuth = authenticate('test_viewer_key')!;
    const customers = listCustomers(viewerAuth);
    expect(customers.length).toBeGreaterThan(0);

    // Viewer cannot read individual customer
    expect(() => getCustomer(viewerAuth, 'cust_001')).toThrow('Permission denied');

    // Viewer can list and read products
    const products = listProducts(viewerAuth);
    expect(products.length).toBeGreaterThan(0);

    // Viewer cannot create tickets
    const ticketResult = createTicket(viewerAuth, {
      customerId: 'cust_001',
      subject: 'Test',
      description: 'Should fail',
    });
    expect(ticketResult.success).toBe(false);
    expect(ticketResult.message).toContain('Permission denied');
  });

  it('should handle order status lifecycle', () => {
    const auth = authenticate('test_admin_key')!;

    // We need a pending order - create one directly
    const db = getDatabase();
    db.prepare(`
      INSERT OR REPLACE INTO orders (id, customer_id, status, total, items, shipping_address)
      VALUES ('ord_lifecycle', 'cust_001', 'pending', 99.99, '[]', '123 Main St')
    `).run();

    // pending -> processing
    let result = updateOrderStatus(auth, { orderId: 'ord_lifecycle', newStatus: 'processing' });
    expect(result.success).toBe(true);

    // processing -> shipped
    result = updateOrderStatus(auth, {
      orderId: 'ord_lifecycle',
      newStatus: 'shipped',
      trackingNumber: 'TRK_LIFECYCLE',
    });
    expect(result.success).toBe(true);

    // shipped -> delivered
    result = updateOrderStatus(auth, { orderId: 'ord_lifecycle', newStatus: 'delivered' });
    expect(result.success).toBe(true);

    // delivered -> refunded
    result = updateOrderStatus(auth, {
      orderId: 'ord_lifecycle',
      newStatus: 'refunded',
      reason: 'Customer returned item',
    });
    expect(result.success).toBe(true);

    // refunded -> can't go anywhere
    result = updateOrderStatus(auth, { orderId: 'ord_lifecycle', newStatus: 'processing' });
    expect(result.success).toBe(false);
  });

  it('should rate limit excessive requests', () => {
    const limiter = new RateLimiter(5, 60000);

    for (let i = 0; i < 5; i++) {
      const result = limiter.consume('flood_user');
      expect(result.allowed).toBe(true);
    }

    const blocked = limiter.consume('flood_user');
    expect(blocked.allowed).toBe(false);

    limiter.destroy();
  });

  it('should record audit trail for operations', () => {
    const auth = authenticate('test_admin_key')!;
    const db = getDatabase();

    // Perform an action
    createTicket(auth, {
      customerId: 'cust_002',
      subject: 'Audit test',
      description: 'Testing audit logging',
    });

    // Check audit log
    const auditEntries = db.prepare(
      "SELECT * FROM audit_log WHERE action = 'tool:create_ticket' ORDER BY id DESC LIMIT 1"
    ).all() as Array<{ action: string; user_id: string; result: string }>;

    expect(auditEntries.length).toBeGreaterThan(0);
    expect(auditEntries[0].action).toBe('tool:create_ticket');
    expect(auditEntries[0].result).toBe('success');
  });
});
