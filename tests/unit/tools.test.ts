// ============================================
// Unit Tests - Tools (Create Ticket, Update Order, Update Ticket)
// ============================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestEnv, setupTestDatabase, teardownTestDatabase } from '../helpers.js';
import { authenticate } from '../../src/security/auth.js';
import { createTicket } from '../../src/tools/createTicket.js';
import { updateOrderStatus } from '../../src/tools/updateOrder.js';
import { updateTicket } from '../../src/tools/updateTicket.js';
import { getDatabase } from '../../src/database/index.js';

beforeAll(() => {
  setupTestEnv();
  setupTestDatabase();
});

afterAll(() => {
  teardownTestDatabase();
});

describe('Create Ticket Tool', () => {
  it('admin should create a ticket successfully', () => {
    const auth = authenticate('test_admin_key')!;
    const result = createTicket(auth, {
      customerId: 'cust_001',
      subject: 'Test ticket',
      description: 'This is a test support ticket',
      priority: 'medium',
    });
    expect(result.success).toBe(true);
    expect(result.ticketId).toBeDefined();
    expect(result.message).toContain('created successfully');
  });

  it('support should create a ticket successfully', () => {
    const auth = authenticate('test_support_key')!;
    const result = createTicket(auth, {
      customerId: 'cust_002',
      orderId: 'ord_003',
      subject: 'Follow up',
      description: 'Following up on wrong item delivery',
      priority: 'high',
    });
    expect(result.success).toBe(true);
  });

  it('viewer should NOT be able to create a ticket', () => {
    const auth = authenticate('test_viewer_key')!;
    const result = createTicket(auth, {
      customerId: 'cust_001',
      subject: 'Should fail',
      description: 'Viewer cannot create tickets',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Permission denied');
  });

  it('should fail for non-existent customer', () => {
    const auth = authenticate('test_admin_key')!;
    const result = createTicket(auth, {
      customerId: 'nonexistent_customer',
      subject: 'Should fail',
      description: 'Customer does not exist',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('not found');
  });

  it('should fail for invalid input (empty subject)', () => {
    const auth = authenticate('test_admin_key')!;
    const result = createTicket(auth, {
      customerId: 'cust_001',
      subject: '',
      description: 'Missing subject',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Validation failed');
  });

  it('should fail for non-existent order', () => {
    const auth = authenticate('test_admin_key')!;
    const result = createTicket(auth, {
      customerId: 'cust_001',
      orderId: 'nonexistent_order',
      subject: 'Bad order ref',
      description: 'Order does not exist',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('not found');
  });
});

describe('Update Order Status Tool', () => {
  it('admin should update order from pending to processing', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateOrderStatus(auth, {
      orderId: 'ord_004',
      newStatus: 'processing',
    });
    expect(result.success).toBe(true);
    expect(result.previousStatus).toBe('pending');
    expect(result.newStatus).toBe('processing');
  });

  it('should update order from processing to shipped with tracking', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateOrderStatus(auth, {
      orderId: 'ord_004',
      newStatus: 'shipped',
      trackingNumber: 'TRK_TEST_001',
    });
    expect(result.success).toBe(true);
    expect(result.newStatus).toBe('shipped');

    // Verify tracking number was saved
    const db = getDatabase();
    const order = db.prepare('SELECT tracking_number FROM orders WHERE id = ?').get('ord_004') as { tracking_number: string };
    expect(order.tracking_number).toBe('TRK_TEST_001');
  });

  it('should reject invalid status transition', () => {
    const auth = authenticate('test_admin_key')!;
    // delivered -> processing is not allowed
    const result = updateOrderStatus(auth, {
      orderId: 'ord_001',
      newStatus: 'processing',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Invalid status transition');
  });

  it('should fail for non-existent order', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateOrderStatus(auth, {
      orderId: 'nonexistent',
      newStatus: 'processing',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('not found');
  });

  it('viewer should NOT be able to update order status', () => {
    const auth = authenticate('test_viewer_key')!;
    const result = updateOrderStatus(auth, {
      orderId: 'ord_003',
      newStatus: 'shipped',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Permission denied');
  });
});

describe('Update Ticket Tool', () => {
  it('admin should update ticket status from open to in_progress', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateTicket(auth, {
      ticketId: 'tkt_001',
      status: 'in_progress',
      assignedTo: 'agent_003',
    });
    expect(result.success).toBe(true);
  });

  it('should update ticket priority', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateTicket(auth, {
      ticketId: 'tkt_002',
      priority: 'urgent',
    });
    expect(result.success).toBe(true);

    // Verify update
    const db = getDatabase();
    const ticket = db.prepare('SELECT priority FROM support_tickets WHERE id = ?').get('tkt_002') as { priority: string };
    expect(ticket.priority).toBe('urgent');
  });

  it('should reject invalid status transition', () => {
    const auth = authenticate('test_admin_key')!;
    // resolved -> in_progress is not allowed (resolved can go to closed or open)
    const result = updateTicket(auth, {
      ticketId: 'tkt_003',
      status: 'in_progress',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Invalid status transition');
  });

  it('should fail for non-existent ticket', () => {
    const auth = authenticate('test_admin_key')!;
    const result = updateTicket(auth, {
      ticketId: 'nonexistent',
      status: 'closed',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('not found');
  });

  it('viewer should NOT be able to update tickets', () => {
    const auth = authenticate('test_viewer_key')!;
    const result = updateTicket(auth, {
      ticketId: 'tkt_001',
      status: 'closed',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('Permission denied');
  });
});
