// ============================================
// Test Helpers - shared setup for all tests
// ============================================

import { initDatabase, closeDatabase, getDatabase } from '../src/database/index.js';
import { resetConfig } from '../src/config/index.js';
import { resetLoggers } from '../src/logging/index.js';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const TEST_DB_PATH = path.resolve(process.cwd(), 'data', 'test.db');

/**
 * Set up test environment variables.
 */
export function setupTestEnv(): void {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_PATH = TEST_DB_PATH;
  process.env.API_KEYS = 'test_admin_key,test_support_key,test_viewer_key';
  process.env.ROLE_MAPPINGS = 'test_admin_key:admin,test_support_key:support,test_viewer_key:viewer';
  process.env.LOG_LEVEL = 'silent';
  process.env.RATE_LIMIT_MAX_REQUESTS = '1000';
  process.env.RATE_LIMIT_WINDOW_MS = '60000';
  process.env.CACHE_TTL_SECONDS = '5';
  process.env.CACHE_MAX_ENTRIES = '100';
  process.env.CIRCUIT_BREAKER_THRESHOLD = '3';
  process.env.METRICS_ENABLED = 'true';
  process.env.TLS_ENABLED = 'false';

  resetConfig();
  resetLoggers();
}

/**
 * Initialize a fresh test database with seed data.
 */
export function setupTestDatabase(): Database.Database {
  // Ensure directory
  const dir = path.dirname(TEST_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Close any existing connection before removing old file
  try { closeDatabase(); } catch { /* ignore if not open */ }

  // Remove old test db
  if (fs.existsSync(TEST_DB_PATH)) {
    try { fs.unlinkSync(TEST_DB_PATH); } catch { /* ignore on Windows lock */ }
  }
  // Also remove WAL/SHM files
  for (const suffix of ['-wal', '-shm']) {
    const f = TEST_DB_PATH + suffix;
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }

  const db = initDatabase();

  // Seed test data
  db.exec(`
    INSERT OR REPLACE INTO customers (id, name, email, phone, tier) VALUES
      ('cust_001', 'Alice Johnson', 'alice@example.com', '+1-555-0101', 'premium'),
      ('cust_002', 'Bob Smith', 'bob@example.com', '+1-555-0102', 'standard'),
      ('cust_003', 'Carol White', 'carol@example.com', '+1-555-0103', 'enterprise');

    INSERT OR REPLACE INTO products (id, name, description, price, category, stock) VALUES
      ('prod_001', 'Wireless Headphones', 'Premium ANC headphones', 299.99, 'electronics', 150),
      ('prod_002', 'Ergonomic Keyboard', 'Mechanical split keyboard', 189.99, 'electronics', 200);

    INSERT OR REPLACE INTO orders (id, customer_id, status, total, items, shipping_address, tracking_number) VALUES
      ('ord_001', 'cust_001', 'delivered', 299.99, '[{"name":"Wireless Headphones","qty":1,"price":299.99}]', '123 Main St', 'TRK001'),
      ('ord_002', 'cust_001', 'shipped', 189.99, '[{"name":"Ergonomic Keyboard","qty":1,"price":189.99}]', '123 Main St', 'TRK002'),
      ('ord_003', 'cust_002', 'processing', 299.99, '[{"name":"Wireless Headphones","qty":1,"price":299.99}]', '456 Oak Ave', null),
      ('ord_004', 'cust_002', 'pending', 189.99, '[{"name":"Ergonomic Keyboard","qty":1,"price":189.99}]', '456 Oak Ave', null);

    INSERT OR REPLACE INTO support_tickets (id, customer_id, order_id, subject, description, status, priority, assigned_to, resolution) VALUES
      ('tkt_001', 'cust_001', 'ord_002', 'Shipping delay', 'Order not delivered yet', 'open', 'high', null, null),
      ('tkt_002', 'cust_002', 'ord_003', 'Wrong item', 'Received wrong item', 'in_progress', 'medium', 'agent_001', null),
      ('tkt_003', 'cust_001', null, 'General inquiry', 'Question about returns', 'resolved', 'low', 'agent_002', 'Provided return policy info');
  `);

  return db;
}

/**
 * Clean up after tests.
 */
export function teardownTestDatabase(): void {
  closeDatabase();
  if (fs.existsSync(TEST_DB_PATH)) {
    try { fs.unlinkSync(TEST_DB_PATH); } catch { /* ignore */ }
  }
}
