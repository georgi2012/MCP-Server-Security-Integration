# Architecture Documentation

## Design Decisions

This document explains the architectural decisions behind the DataFlow MCP Server.

---

## 1. Technology Choices

### Node.js + TypeScript
- **Why**: TypeScript provides type safety critical for a production system handling sensitive data. Node.js' async I/O model handles concurrent requests efficiently. The MCP SDK has first-class TypeScript/Node.js support.
- **Alternative considered**: Python — rejected due to the task requirement favoring Node.js.

### SQLite with better-sqlite3
- **Why**: Synchronous API (faster for MCP's request/response pattern), WAL mode for concurrent reads, zero external dependencies, single-file database for easy deployment and backup.
- **Trade-off**: Not suitable for horizontal scaling. For multi-instance deployment, swap to PostgreSQL.

### Pino for Logging
- **Why**: Fastest structured JSON logger for Node.js. Supports transports (file, stdout). Low overhead in production.

### Zod for Validation
- **Why**: Runtime type validation with TypeScript inference. Used for both configuration and tool input validation.

---

## 2. Security Architecture

### API Key Authentication
- Simple, stateless authentication suitable for server-to-server communication.
- Keys are stored as environment variables (never in code or database).
- Keys are masked in all logs (only last 4 characters shown).

### Role-Based Access Control (RBAC)
Three roles with the principle of least privilege:
- **admin**: Full access, can see sensitive data (PII).
- **support**: Full access to operations, but sensitive data is masked.
- **viewer**: Read-only, list-only access for monitoring/reporting.

### Sensitive Data Handling
- Email, phone, and shipping address are masked for non-admin roles.
- Masking is applied at the resource layer, not the database layer, ensuring data integrity while protecting PII.

### Audit Trail
- Dual logging: database table (`audit_log`) + file-based audit log.
- Every authentication, resource access, and tool execution is logged with user, role, action, result, and duration.

---

## 3. Resource Design

### URI Patterns
Following MCP resource specification:
- `{type}://list` — Collection listing
- `{type}://{type}/{id}` — Individual resource

### Four Resource Types
1. **Customers** — Core entity, linked to orders and tickets.
2. **Orders** — Transaction records with status lifecycle.
3. **Support Tickets** — Customer issues with status workflow.
4. **Products** — Catalog data (less sensitive, longer cache TTL).

### Permission Filtering
- Resources check permissions before any database access.
- `viewer` role gets `list` but not `read` for customers (can see names in list but not individual profiles with PII).

---

## 4. Tool Design

### State Machine Validation
Both order and ticket status updates enforce valid state transitions:

**Order Lifecycle:**
```
pending → processing → shipped → delivered → refunded
       ↘ cancelled   ↘ cancelled ↘ cancelled
```

**Ticket Lifecycle:**
```
open → in_progress → waiting_customer → resolved → closed
                   ↘ resolved         ↘ closed     ↘ open (reopen)
```

### Transaction Safety
- All data modifications run inside SQLite transactions.
- If any step fails (e.g., customer not found), the entire operation rolls back.

### Input Validation
- Zod schemas validate all tool inputs before processing.
- Error messages are sanitized to avoid leaking internal details.

---

## 5. Resilience Patterns

### Circuit Breaker
- Wraps all database operations.
- Opens after N consecutive failures (configurable threshold).
- Transitions: CLOSED → OPEN → HALF_OPEN → CLOSED.
- Prevents cascading failures when the database is unavailable.

### Rate Limiting
- Token bucket algorithm per user.
- Configurable max requests per time window.
- Prevents abuse and protects server resources.

### Graceful Degradation
- Circuit breaker returns clear error messages when open.
- Health endpoint reports degraded/unhealthy status.
- Server continues operating for healthy components.

---

## 6. Performance Architecture

### Caching Strategy
- **LRU cache** with configurable TTL and max entries.
- Different TTLs per resource type:
  - Products: 5 min (rarely changes)
  - Customers: 2 min (semi-static)
  - Tickets/Orders: 1 min (frequently updated)
- Cache invalidation on writes (create ticket, update order).
- Cache keys include role to prevent data leakage between roles.

### Database Optimization
- **WAL mode**: Allows concurrent reads while writing.
- **Indexes**: On foreign keys and frequently queried columns.
- **Prepared statements**: Compiled once, executed many times.
- **Busy timeout**: 5 seconds to handle write contention.

---

## 7. Monitoring Architecture

### Three-Layer Monitoring
1. **Health checks**: Binary healthy/unhealthy per component.
2. **Metrics**: Counters, gauges, histograms for quantitative monitoring.
3. **Audit log**: Full trail of who did what and when.

### Health Check Types
- **Liveness** (`/health/live`): Is the process running?
- **Readiness** (`/health/ready`): Can the server handle requests?
- **Detailed** (`/health`): Component-level health status.

### Metrics Collected
- Request counters (by resource type and tool)
- Duration histograms (p50, p95, p99)
- Cache hit rate
- Error counts by category
- Rate limiter active keys
- Circuit breaker states

---

## 8. Deployment Architecture

### Docker
- Multi-stage build: Build stage (with devDependencies) → Production stage (minimal).
- Non-root user for security.
- Built-in health checks for orchestrator integration.
- Volume mounts for persistent data.

### Configuration Management
- Environment variables for all configuration.
- `.env.example` template with documentation.
- Zod schema validates all config at startup (fail fast).

---

## 9. Future Considerations

- **PostgreSQL**: For multi-instance horizontal scaling.
- **Redis**: For distributed caching and rate limiting.
- **OpenTelemetry**: For distributed tracing.
- **WebSocket transport**: For real-time MCP communication.
- **OIDC/JWT**: For more sophisticated authentication.
