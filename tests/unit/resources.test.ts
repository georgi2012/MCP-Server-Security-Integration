// ============================================
// Unit Tests - Resources (Customers, Orders, Tickets, Products)
// ============================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestEnv, setupTestDatabase, teardownTestDatabase } from '../helpers.js';
import { authenticate } from '../../src/security/auth.js';
import { listCustomers, getCustomer, searchCustomers } from '../../src/resources/customers.js';
import { listOrders, getOrder } from '../../src/resources/orders.js';
import { listTickets, getTicket } from '../../src/resources/tickets.js';
import { listProducts, getProduct } from '../../src/resources/products.js';

beforeAll(() => {
  setupTestEnv();
  setupTestDatabase();
});

afterAll(() => {
  teardownTestDatabase();
});

describe('Customer Resource', () => {
  it('admin should list all customers', () => {
    const auth = authenticate('test_admin_key')!;
    const customers = listCustomers(auth);
    expect(customers.length).toBe(3);
  });

  it('admin should get a single customer with full details', () => {
    const auth = authenticate('test_admin_key')!;
    const customer = getCustomer(auth, 'cust_001');
    expect(customer).not.toBeNull();
    expect(customer!.name).toBe('Alice Johnson');
    expect(customer!.email).toBe('alice@example.com');
  });

  it('support should get customer with masked email', () => {
    const auth = authenticate('test_support_key')!;
    const customer = getCustomer(auth, 'cust_001');
    expect(customer).not.toBeNull();
    expect(customer!.name).toBe('Alice Johnson');
    expect(customer!.email).not.toBe('alice@example.com');
    expect((customer!.email as string)).toContain('***');
  });

  it('should return null for non-existent customer', () => {
    const auth = authenticate('test_admin_key')!;
    const customer = getCustomer(auth, 'nonexistent');
    expect(customer).toBeNull();
  });

  it('viewer should not be able to read individual customer', () => {
    const auth = authenticate('test_viewer_key')!;
    expect(() => getCustomer(auth, 'cust_001')).toThrow('Permission denied');
  });

  it('should search customers by name', () => {
    const auth = authenticate('test_admin_key')!;
    const results = searchCustomers(auth, 'Alice');
    expect(results.length).toBe(1);
    expect(results[0].name).toBe('Alice Johnson');
  });

  it('should search customers by email', () => {
    const auth = authenticate('test_admin_key')!;
    const results = searchCustomers(auth, 'bob@');
    expect(results.length).toBe(1);
  });

  it('should return empty for non-matching search', () => {
    const auth = authenticate('test_admin_key')!;
    const results = searchCustomers(auth, 'zzz_nonexistent');
    expect(results.length).toBe(0);
  });
});

describe('Order Resource', () => {
  it('admin should list all orders', () => {
    const auth = authenticate('test_admin_key')!;
    const orders = listOrders(auth);
    expect(orders.length).toBe(4);
  });

  it('should filter orders by customer ID', () => {
    const auth = authenticate('test_admin_key')!;
    const orders = listOrders(auth, 'cust_001');
    expect(orders.length).toBe(2);
  });

  it('should get a single order with parsed items', () => {
    const auth = authenticate('test_admin_key')!;
    const order = getOrder(auth, 'ord_001');
    expect(order).not.toBeNull();
    expect(order!.status).toBe('delivered');
    expect(Array.isArray(order!.items)).toBe(true);
  });

  it('should return null for non-existent order', () => {
    const auth = authenticate('test_admin_key')!;
    const order = getOrder(auth, 'nonexistent');
    expect(order).toBeNull();
  });
});

describe('Support Ticket Resource', () => {
  it('admin should list all tickets', () => {
    const auth = authenticate('test_admin_key')!;
    const tickets = listTickets(auth);
    expect(tickets.length).toBe(3);
  });

  it('should filter tickets by customer ID', () => {
    const auth = authenticate('test_admin_key')!;
    const tickets = listTickets(auth, { customerId: 'cust_001' });
    expect(tickets.length).toBe(2);
  });

  it('should filter tickets by status', () => {
    const auth = authenticate('test_admin_key')!;
    const tickets = listTickets(auth, { status: 'open' });
    expect(tickets.length).toBe(1);
  });

  it('should get a single ticket', () => {
    const auth = authenticate('test_admin_key')!;
    const ticket = getTicket(auth, 'tkt_001');
    expect(ticket).not.toBeNull();
    expect(ticket!.subject).toBe('Shipping delay');
  });
});

describe('Product Resource', () => {
  it('admin should list all products', () => {
    const auth = authenticate('test_admin_key')!;
    const products = listProducts(auth);
    expect(products.length).toBe(2);
  });

  it('should filter products by category', () => {
    const auth = authenticate('test_admin_key')!;
    const products = listProducts(auth, 'electronics');
    expect(products.length).toBe(2);
  });

  it('viewer should be able to read products', () => {
    const auth = authenticate('test_viewer_key')!;
    const product = getProduct(auth, 'prod_001');
    expect(product).not.toBeNull();
    expect(product!.name).toBe('Wireless Headphones');
  });

  it('should return null for non-existent product', () => {
    const auth = authenticate('test_admin_key')!;
    const product = getProduct(auth, 'nonexistent');
    expect(product).toBeNull();
  });
});
