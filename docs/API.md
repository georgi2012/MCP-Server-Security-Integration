# API Documentation

## MCP Protocol

This server implements the [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) specification, providing resources and tools accessible to AI clients.

---

## Authentication

All requests require a valid API key set via the `MCP_API_KEY` environment variable.

### Roles

| Role | Description |
|---|---|
| `admin` | Full access. Can view sensitive PII. All tools available. |
| `support` | Full operational access. Sensitive data is masked. All tools available. |
| `viewer` | Read-only access. List only (no individual records for customers). Only search tool. |

---

## Resources

Resources are read-only data endpoints accessed via URI patterns.

### `customers://list`

Returns a JSON array of all customers.

**Response fields**: `id`, `name`, `email`*, `phone`*, `tier`, `created_at`, `updated_at`

*Sensitive fields masked for non-admin roles.

**Example response (admin):**
```json
[
  {
    "id": "cust_001",
    "name": "Alice Johnson",
    "email": "alice@example.com",
    "phone": "+1-555-0101",
    "tier": "premium",
    "created_at": "2025-01-15T10:00:00",
    "updated_at": "2025-01-15T10:00:00"
  }
]
```

**Example response (support):**
```json
[
  {
    "id": "cust_001",
    "name": "Alice Johnson",
    "email": "al***@example.com",
    "phone": "***-0101",
    "tier": "premium"
  }
]
```

---

### `customers://customer/{customerId}`

Returns a single customer by ID. **Requires `read` permission** (not available to `viewer`).

---

### `orders://list`

Returns all orders. Each order's `items` field is parsed from JSON into an array.

**Response fields**: `id`, `customer_id`, `status`, `total`, `items`, `shipping_address`*, `tracking_number`, `created_at`, `updated_at`

**Order statuses**: `pending`, `processing`, `shipped`, `delivered`, `cancelled`, `refunded`

---

### `orders://order/{orderId}`

Returns a single order by ID.

---

### `tickets://list`

Returns all support tickets.

**Response fields**: `id`, `customer_id`, `order_id`, `subject`, `description`, `status`, `priority`, `assigned_to`, `resolution`, `created_at`, `updated_at`

**Ticket statuses**: `open`, `in_progress`, `waiting_customer`, `resolved`, `closed`

**Ticket priorities**: `low`, `medium`, `high`, `urgent`

---

### `tickets://ticket/{ticketId}`

Returns a single support ticket by ID.

---

### `products://list`

Returns all products.

**Response fields**: `id`, `name`, `description`, `price`, `category`, `stock`, `created_at`, `updated_at`

---

### `products://product/{productId}`

Returns a single product by ID.

---

## Tools

Tools perform data modifications with full validation, audit logging, and transaction safety.

### `create_ticket`

Creates a new support ticket.

**Parameters:**
| Name | Type | Required | Description |
|---|---|---|---|
| `customerId` | string | ✅ | Customer ID |
| `orderId` | string | ❌ | Related order ID |
| `subject` | string | ✅ | Ticket subject (max 200 chars) |
| `description` | string | ✅ | Ticket description (max 5000 chars) |
| `priority` | enum | ❌ | `low`, `medium` (default), `high`, `urgent` |

**Response:**
```json
{
  "success": true,
  "ticketId": "tkt_a1b2c3d4",
  "message": "Support ticket tkt_a1b2c3d4 created successfully"
}
```

**Error cases:**
- Customer not found
- Order not found (if provided)
- Validation failure (empty subject/description)
- Permission denied (viewer role)

---

### `update_order_status`

Updates the status of an order. Enforces valid state transitions.

**Parameters:**
| Name | Type | Required | Description |
|---|---|---|---|
| `orderId` | string | ✅ | Order ID |
| `newStatus` | enum | ✅ | Target status |
| `trackingNumber` | string | ❌ | Tracking number (required when shipping) |
| `reason` | string | ❌ | Reason for status change |

**Valid transitions:**
| From | Allowed To |
|---|---|
| `pending` | `processing`, `cancelled` |
| `processing` | `shipped`, `cancelled` |
| `shipped` | `delivered`, `cancelled` |
| `delivered` | `refunded` |
| `cancelled` | — |
| `refunded` | — |

**Response:**
```json
{
  "success": true,
  "message": "Order ord_001 status updated: pending → processing",
  "previousStatus": "pending",
  "newStatus": "processing"
}
```

---

### `update_ticket`

Updates a support ticket's status, priority, assignment, or resolution.

**Parameters:**
| Name | Type | Required | Description |
|---|---|---|---|
| `ticketId` | string | ✅ | Ticket ID |
| `status` | enum | ❌ | New status |
| `priority` | enum | ❌ | New priority |
| `assignedTo` | string | ❌ | Agent ID to assign |
| `resolution` | string | ❌ | Resolution notes |

**Valid status transitions:**
| From | Allowed To |
|---|---|
| `open` | `in_progress`, `closed` |
| `in_progress` | `waiting_customer`, `resolved`, `closed` |
| `waiting_customer` | `in_progress`, `resolved`, `closed` |
| `resolved` | `closed`, `open` |
| `closed` | `open` |

---

### `search_customers`

Searches customers by name or email.

**Parameters:**
| Name | Type | Required | Description |
|---|---|---|---|
| `query` | string | ✅ | Search string |

**Response:**
```json
{
  "success": true,
  "results": [...],
  "count": 2
}
```

---

## HTTP Endpoints (Health & Monitoring)

These endpoints are served on the configured `PORT` (default: 3000).

| Endpoint | Method | Description |
|---|---|---|
| `/health` | GET | Overall health status with component checks |
| `/health/live` | GET | Liveness probe (is the process running?) |
| `/health/ready` | GET | Readiness probe (can it handle requests?) |
| `/metrics` | GET | JSON metrics (counters, histograms, gauges) |
| `/dashboard` | GET | HTML monitoring dashboard (auto-refresh) |
