// ============================================
// DataFlow MCP Server - Database Seed Script
// ============================================
// Seeds the database with sample e-commerce data.

import { v4 as uuidv4 } from 'uuid';
import { initDatabase, getDatabase } from './index.js';

// Force config load
import '../config/index.js';

function seed(): void {
  console.log('🌱 Seeding database...');
  const db = initDatabase();

  // Clear existing data
  db.exec('DELETE FROM support_tickets');
  db.exec('DELETE FROM orders');
  db.exec('DELETE FROM customers');
  db.exec('DELETE FROM products');

  // --- Products ---
  const products = [
    { id: uuidv4(), name: 'Wireless Headphones Pro', description: 'Premium wireless headphones with ANC', price: 299.99, category: 'electronics', stock: 150 },
    { id: uuidv4(), name: 'Ergonomic Keyboard', description: 'Split mechanical keyboard with RGB', price: 189.99, category: 'electronics', stock: 200 },
    { id: uuidv4(), name: 'Ultra HD Monitor 27"', description: '4K IPS panel, 144Hz refresh rate', price: 549.99, category: 'electronics', stock: 75 },
    { id: uuidv4(), name: 'Standing Desk Pro', description: 'Electric height-adjustable desk', price: 699.99, category: 'furniture', stock: 50 },
    { id: uuidv4(), name: 'Laptop Backpack', description: 'Water-resistant backpack for 15" laptops', price: 79.99, category: 'accessories', stock: 300 },
    { id: uuidv4(), name: 'USB-C Hub 7-in-1', description: 'Multi-port hub with HDMI, USB-A, SD card', price: 49.99, category: 'accessories', stock: 500 },
    { id: uuidv4(), name: 'Webcam 4K', description: 'Ultra HD webcam with auto-focus', price: 129.99, category: 'electronics', stock: 120 },
    { id: uuidv4(), name: 'Desk Lamp LED', description: 'Adjustable LED desk lamp with USB charging', price: 59.99, category: 'furniture', stock: 250 },
  ];

  const insertProduct = db.prepare(
    'INSERT INTO products (id, name, description, price, category, stock) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const p of products) {
    insertProduct.run(p.id, p.name, p.description, p.price, p.category, p.stock);
  }
  console.log(`  ✅ Inserted ${products.length} products`);

  // --- Customers ---
  const customers = [
    { id: 'cust_001', name: 'Alice Johnson', email: 'alice@example.com', phone: '+1-555-0101', tier: 'premium' },
    { id: 'cust_002', name: 'Bob Smith', email: 'bob@example.com', phone: '+1-555-0102', tier: 'standard' },
    { id: 'cust_003', name: 'Carol White', email: 'carol@example.com', phone: '+1-555-0103', tier: 'enterprise' },
    { id: 'cust_004', name: 'David Brown', email: 'david@example.com', phone: '+1-555-0104', tier: 'standard' },
    { id: 'cust_005', name: 'Eva Martinez', email: 'eva@example.com', phone: '+1-555-0105', tier: 'premium' },
  ];

  const insertCustomer = db.prepare(
    'INSERT INTO customers (id, name, email, phone, tier) VALUES (?, ?, ?, ?, ?)'
  );
  for (const c of customers) {
    insertCustomer.run(c.id, c.name, c.email, c.phone, c.tier);
  }
  console.log(`  ✅ Inserted ${customers.length} customers`);

  // --- Orders ---
  const orders = [
    { id: 'ord_001', customer_id: 'cust_001', status: 'delivered', total: 489.98, items: JSON.stringify([{ productId: products[0].id, name: products[0].name, qty: 1, price: 299.99 }, { productId: products[1].id, name: products[1].name, qty: 1, price: 189.99 }]), shipping_address: '123 Main St, Springfield, IL 62701', tracking_number: 'TRK001ABC' },
    { id: 'ord_002', customer_id: 'cust_001', status: 'shipped', total: 549.99, items: JSON.stringify([{ productId: products[2].id, name: products[2].name, qty: 1, price: 549.99 }]), shipping_address: '123 Main St, Springfield, IL 62701', tracking_number: 'TRK002DEF' },
    { id: 'ord_003', customer_id: 'cust_002', status: 'processing', total: 129.98, items: JSON.stringify([{ productId: products[4].id, name: products[4].name, qty: 1, price: 79.99 }, { productId: products[5].id, name: products[5].name, qty: 1, price: 49.99 }]), shipping_address: '456 Oak Ave, Chicago, IL 60601', tracking_number: null },
    { id: 'ord_004', customer_id: 'cust_003', status: 'pending', total: 699.99, items: JSON.stringify([{ productId: products[3].id, name: products[3].name, qty: 1, price: 699.99 }]), shipping_address: '789 Corp Blvd, New York, NY 10001', tracking_number: null },
    { id: 'ord_005', customer_id: 'cust_004', status: 'cancelled', total: 129.99, items: JSON.stringify([{ productId: products[6].id, name: products[6].name, qty: 1, price: 129.99 }]), shipping_address: '321 Pine Rd, Austin, TX 73301', tracking_number: null },
    { id: 'ord_006', customer_id: 'cust_005', status: 'delivered', total: 359.98, items: JSON.stringify([{ productId: products[0].id, name: products[0].name, qty: 1, price: 299.99 }, { productId: products[7].id, name: products[7].name, qty: 1, price: 59.99 }]), shipping_address: '654 Elm St, Seattle, WA 98101', tracking_number: 'TRK006GHI' },
  ];

  const insertOrder = db.prepare(
    'INSERT INTO orders (id, customer_id, status, total, items, shipping_address, tracking_number) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const o of orders) {
    insertOrder.run(o.id, o.customer_id, o.status, o.total, o.items, o.shipping_address, o.tracking_number);
  }
  console.log(`  ✅ Inserted ${orders.length} orders`);

  // --- Support Tickets ---
  const tickets = [
    { id: 'tkt_001', customer_id: 'cust_001', order_id: 'ord_002', subject: 'Shipping delay', description: 'My order has been shipped for 2 weeks but not delivered yet.', status: 'open', priority: 'high', assigned_to: null, resolution: null },
    { id: 'tkt_002', customer_id: 'cust_002', order_id: 'ord_003', subject: 'Wrong item received', description: 'I received the wrong color backpack. I ordered black but received grey.', status: 'in_progress', priority: 'medium', assigned_to: 'agent_001', resolution: null },
    { id: 'tkt_003', customer_id: 'cust_004', order_id: 'ord_005', subject: 'Refund not received', description: 'I cancelled my order 5 days ago but haven\'t received the refund.', status: 'waiting_customer', priority: 'medium', assigned_to: 'agent_002', resolution: null },
    { id: 'tkt_004', customer_id: 'cust_003', order_id: null, subject: 'Bulk pricing inquiry', description: 'We need pricing for 50 units of the Standing Desk Pro for our office.', status: 'open', priority: 'low', assigned_to: null, resolution: null },
    { id: 'tkt_005', customer_id: 'cust_005', order_id: 'ord_006', subject: 'Product defect', description: 'The headphones stopped working after 1 week. Left ear has no sound.', status: 'resolved', priority: 'high', assigned_to: 'agent_001', resolution: 'Replacement unit shipped via express. Original unit return label sent.' },
  ];

  const insertTicket = db.prepare(
    'INSERT INTO support_tickets (id, customer_id, order_id, subject, description, status, priority, assigned_to, resolution) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const t of tickets) {
    insertTicket.run(t.id, t.customer_id, t.order_id, t.subject, t.description, t.status, t.priority, t.assigned_to, t.resolution);
  }
  console.log(`  ✅ Inserted ${tickets.length} support tickets`);

  console.log('🎉 Database seeded successfully!');
}

seed();
