// ============================================
// DataFlow MCP Server - Database Module
// ============================================
// SQLite database with connection pooling and resource management.

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { getConfig } from '../config/index.js';
import { getLogger } from '../logging/index.js';

let _db: Database.Database | null = null;

/**
 * Initialize database, creating the file and tables if they don't exist.
 */
export function initDatabase(): Database.Database {
  const config = getConfig();
  const logger = getLogger();
  const dbPath = config.database.path;

  // Ensure directory exists
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  logger.info({ dbPath }, 'Initializing database');

  const db = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      tier TEXT NOT NULL DEFAULT 'standard' CHECK(tier IN ('standard', 'premium', 'enterprise')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')),
      total REAL NOT NULL CHECK(total >= 0),
      items TEXT NOT NULL DEFAULT '[]',
      shipping_address TEXT,
      tracking_number TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      order_id TEXT,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
      priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
      assigned_to TEXT,
      resolution TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL CHECK(price >= 0),
      category TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      action TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      resource TEXT,
      tool TEXT,
      params TEXT,
      result TEXT NOT NULL,
      details TEXT,
      duration_ms REAL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_customer ON support_tickets(customer_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_status ON support_tickets(status);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
  `);

  logger.info('Database initialized successfully');
  _db = db;
  return db;
}

/**
 * Get the database connection (singleton).
 */
export function getDatabase(): Database.Database {
  if (!_db) {
    return initDatabase();
  }
  return _db;
}

/**
 * Close the database connection.
 */
export function closeDatabase(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

/**
 * Run a query inside a transaction for data integrity.
 */
export function runInTransaction<T>(fn: (db: Database.Database) => T): T {
  const db = getDatabase();
  const transaction = db.transaction(() => fn(db));
  return transaction();
}

/**
 * Record an audit entry in the database.
 */
export function recordAudit(entry: {
  action: string;
  userId: string;
  role: string;
  resource?: string;
  tool?: string;
  params?: Record<string, unknown>;
  result: string;
  details?: string;
  durationMs?: number;
}): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO audit_log (action, user_id, role, resource, tool, params, result, details, duration_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    entry.action,
    entry.userId,
    entry.role,
    entry.resource || null,
    entry.tool || null,
    entry.params ? JSON.stringify(entry.params) : null,
    entry.result,
    entry.details || null,
    entry.durationMs || null,
  );
}
