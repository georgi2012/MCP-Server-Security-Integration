// ============================================
// Unit Tests - Authentication & Authorization
// ============================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestEnv, setupTestDatabase, teardownTestDatabase } from '../helpers.js';
import { authenticate, checkResourcePermission, checkToolPermission, filterSensitiveData } from '../../src/security/auth.js';

beforeAll(() => {
  setupTestEnv();
  setupTestDatabase();
});

afterAll(() => {
  teardownTestDatabase();
});

describe('Authentication', () => {
  it('should authenticate with a valid admin API key', () => {
    const auth = authenticate('test_admin_key');
    expect(auth).not.toBeNull();
    expect(auth!.role).toBe('admin');
    expect(auth!.permissions.canViewSensitiveData).toBe(true);
  });

  it('should authenticate with a valid support API key', () => {
    const auth = authenticate('test_support_key');
    expect(auth).not.toBeNull();
    expect(auth!.role).toBe('support');
    expect(auth!.permissions.canViewSensitiveData).toBe(false);
  });

  it('should authenticate with a valid viewer API key', () => {
    const auth = authenticate('test_viewer_key');
    expect(auth).not.toBeNull();
    expect(auth!.role).toBe('viewer');
  });

  it('should return null for invalid API key', () => {
    const auth = authenticate('invalid_key_12345');
    expect(auth).toBeNull();
  });

  it('should return null for missing API key', () => {
    const auth = authenticate(undefined);
    expect(auth).toBeNull();
  });

  it('should return null for empty API key', () => {
    const auth = authenticate('');
    expect(auth).toBeNull();
  });
});

describe('Resource Permissions', () => {
  it('admin should have read access to customers', () => {
    const auth = authenticate('test_admin_key')!;
    expect(checkResourcePermission(auth, 'customer', 'read')).toBe(true);
  });

  it('admin should have list access to orders', () => {
    const auth = authenticate('test_admin_key')!;
    expect(checkResourcePermission(auth, 'order', 'list')).toBe(true);
  });

  it('viewer should have list access but not read to customers', () => {
    const auth = authenticate('test_viewer_key')!;
    expect(checkResourcePermission(auth, 'customer', 'list')).toBe(true);
    expect(checkResourcePermission(auth, 'customer', 'read')).toBe(false);
  });

  it('should deny access to non-existent resource types', () => {
    const auth = authenticate('test_admin_key')!;
    expect(checkResourcePermission(auth, 'nonexistent', 'read')).toBe(false);
  });
});

describe('Tool Permissions', () => {
  it('admin should have access to all tools', () => {
    const auth = authenticate('test_admin_key')!;
    expect(checkToolPermission(auth, 'create_ticket')).toBe(true);
    expect(checkToolPermission(auth, 'update_order_status')).toBe(true);
    expect(checkToolPermission(auth, 'update_ticket')).toBe(true);
    expect(checkToolPermission(auth, 'search_customers')).toBe(true);
  });

  it('viewer should only have access to search_customers', () => {
    const auth = authenticate('test_viewer_key')!;
    expect(checkToolPermission(auth, 'search_customers')).toBe(true);
    expect(checkToolPermission(auth, 'create_ticket')).toBe(false);
    expect(checkToolPermission(auth, 'update_order_status')).toBe(false);
  });
});

describe('Sensitive Data Filtering', () => {
  it('admin should see all data', () => {
    const auth = authenticate('test_admin_key')!;
    const data = { name: 'Alice', email: 'alice@example.com', phone: '+1-555-0101' };
    const filtered = filterSensitiveData(data, auth);
    expect(filtered.email).toBe('alice@example.com');
    expect(filtered.phone).toBe('+1-555-0101');
  });

  it('support should see masked sensitive data', () => {
    const auth = authenticate('test_support_key')!;
    const data = { name: 'Alice', email: 'alice@example.com', phone: '+1-555-0101' };
    const filtered = filterSensitiveData(data, auth);
    expect(filtered.name).toBe('Alice');
    expect(filtered.email).not.toBe('alice@example.com');
    expect(filtered.email).toContain('***');
    expect(filtered.phone).toContain('***');
  });

  it('viewer should see masked sensitive data', () => {
    const auth = authenticate('test_viewer_key')!;
    const data = { name: 'Bob', email: 'bob@example.com', shipping_address: '456 Oak Ave, Chicago, IL 60601' };
    const filtered = filterSensitiveData(data, auth);
    expect(filtered.name).toBe('Bob');
    expect(filtered.email).toContain('***');
    expect(filtered.shipping_address).toContain('***');
  });
});
