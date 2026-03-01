# DataFlow MCP Server

A **production-ready Model Context Protocol (MCP) server** for e-commerce customer service AI integration. Built with Node.js and TypeScript, this server provides secure, monitored access to customer, order, product, and support ticket data for AI-powered customer service assistants.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Features](#features)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [Security](#security)
- [Monitoring](#monitoring)
- [Testing](#testing)
- [Docker Deployment](#docker-deployment)
- [Production Deployment Guide](#production-deployment-guide)
- [Disaster Recovery](#disaster-recovery)
- [Project Structure](#project-structure)

---

## Overview

DataFlow MCP Server is designed for enterprise e-commerce environments where an AI assistant needs access to:

- **Customer data** — profiles, tiers, contact info
- **Order management** — order history, status tracking, lifecycle management
- **Support tickets** — creation, assignment, status tracking, resolution
- **Product catalog** — inventory, pricing, categories

The server enforces strict security (API key auth, RBAC, audit logging), provides comprehensive monitoring (health checks, metrics, dashboards), and is built for resilience (circuit breakers, rate limiting, graceful degradation).

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│                     MCP Client (AI)                       │
│                  (Claude, GPT, etc.)                      │
└─────────────────────┬────────────────────────────────────┘
                      │ stdio (MCP Protocol)
┌─────────────────────▼────────────────────────────────────┐
│                 DataFlow MCP Server                       │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │   Auth &   │  │   Rate       │  │  Circuit         │  │
│  │   RBAC     │  │   Limiter    │  │  Breaker         │  │
│  └──────┬─────┘  └──────┬───────┘  └────────┬─────────┘  │
│         └────────────────┼───────────────────┘            │
│  ┌───────────────────────▼───────────────────────────┐    │
│  │              Resource & Tool Handlers              │    │
│  │  ┌──────────┐ ┌────────┐ ┌─────────┐ ┌────────┐  │    │
│  │  │Customers │ │ Orders │ │ Tickets │ │Products│  │    │
│  │  └──────────┘ └────────┘ └─────────┘ └────────┘  │    │
│  └───────────────────────┬───────────────────────────┘    │
│  ┌───────────────────────▼───────────────────────────┐    │
│  │            Cache Layer (LRU + TTL)                 │    │
│  └───────────────────────┬───────────────────────────┘    │
│  ┌───────────────────────▼───────────────────────────┐    │
│  │           SQLite Database (WAL mode)               │    │
│  └───────────────────────────────────────────────────┘    │
│  ┌───────────────────────────────────────────────────┐    │
│  │     Monitoring: Health + Metrics + Audit Log       │    │
│  └───────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────┘
          │ HTTP
┌─────────▼──────────────────────────────────────────────┐
│        Health / Metrics / Dashboard Server               │
│  GET /health  GET /metrics  GET /dashboard               │
└──────────────────────────────────────────────────────────┘
```

See [ARCHITECTURE.md](./docs/ARCHITECTURE.md) for detailed design decisions.

---

## Features

| Category | Feature |
|---|---|
| **Security** | API key authentication, role-based access control (admin/support/viewer), sensitive data masking, audit logging, TLS/SSL support |
| **Resources** | Customers, Orders, Support Tickets, Products — with URI patterns and filtering |
| **Tools** | Create ticket, update order status, update ticket, search customers — with input validation |
| **Resilience** | Circuit breaker pattern, rate limiting, graceful degradation, timeout handling |
| **Performance** | In-memory LRU cache, SQLite WAL mode, connection reuse |
| **Monitoring** | Health checks (live/ready), metrics collection, monitoring dashboard, error tracking |
| **Production** | Docker containerization, structured logging, configuration management |

---

## Quick Start

### Prerequisites

- **Node.js 20+** (LTS recommended)
- **npm 10+**

### Installation

```bash
# Clone the repository
git clone <repo-url>
cd dataflow-mcp-server

# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env with your API keys

# Seed the database with sample data
npm run seed

# Start the server
npm run dev
```

### Using with Claude Desktop

Add to your Claude Desktop `config.json`:

```json
{
  "mcpServers": {
    "dataflow": {
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "/path/to/dataflow-mcp-server",
      "env": {
        "MCP_API_KEY": "dk_admin_a1b2c3d4e5f6"
      }
    }
  }
}
```

---

## Configuration

All configuration is managed via environment variables. See `.env.example` for the full list.

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | Environment (`development`, `production`, `test`) | `development` |
| `PORT` | HTTP health server port | `3000` |
| `DATABASE_PATH` | SQLite database file path | `./data/dataflow.db` |
| `API_KEYS` | Comma-separated valid API keys | Required |
| `ROLE_MAPPINGS` | `key:role` comma-separated mappings | Required |
| `TLS_ENABLED` | Enable HTTPS for health server | `false` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window | `100` |
| `CACHE_TTL_SECONDS` | Cache entry TTL | `300` |
| `LOG_LEVEL` | Logging level | `info` |

---

## API Reference

### Resources (Read)

| URI Pattern | Description | Roles |
|---|---|---|
| `customers://list` | List all customers | admin, support, viewer |
| `customers://customer/{id}` | Get customer by ID | admin, support |
| `orders://list` | List all orders | admin, support, viewer |
| `orders://order/{id}` | Get order by ID | admin, support |
| `tickets://list` | List support tickets | admin, support, viewer |
| `tickets://ticket/{id}` | Get ticket by ID | admin, support |
| `products://list` | List all products | admin, support, viewer |
| `products://product/{id}` | Get product by ID | admin, support, viewer |

### Tools (Write)

| Tool | Description | Roles |
|---|---|---|
| `create_ticket` | Create a new support ticket | admin, support |
| `update_order_status` | Update order status (with state machine) | admin, support |
| `update_ticket` | Update ticket status/priority/assignment | admin, support |
| `search_customers` | Search customers by name/email | admin, support, viewer |

---

## Security

### Authentication
API key-based authentication. Pass the key via `MCP_API_KEY` environment variable.

### Role-Based Access Control

| Role | Resources | Tools | Sensitive Data |
|---|---|---|---|
| `admin` | Full read + list | All tools | Visible |
| `support` | Full read + list | All tools | Masked |
| `viewer` | List only | Search only | Masked |

### Audit Logging
Every resource access and tool execution is logged to both the database `audit_log` table and the file-based audit log.

---

## Monitoring

### Health Endpoints

- `GET /health` — Overall health status
- `GET /health/live` — Liveness probe (Kubernetes)
- `GET /health/ready` — Readiness probe (Kubernetes)
- `GET /metrics` — JSON metrics data
- `GET /dashboard` — HTML monitoring dashboard (auto-refreshes)

---

## Testing

```bash
# Run all tests
npm test

# Run with watch mode
npm run test:watch

# Run with coverage
npm run test:coverage
```

Tests include:
- **Unit tests**: Auth, resources, tools, cache, rate limiter, circuit breaker, monitoring
- **Integration tests**: End-to-end customer service workflows, RBAC enforcement, order lifecycle

---

## Docker Deployment

```bash
# Build and start
docker-compose up -d

# Check logs
docker-compose logs -f

# Stop
docker-compose down
```

The Docker setup includes:
- Multi-stage build for minimal image size
- Non-root user for security
- Health checks built in
- Volume mounts for data persistence
- Resource limits (CPU/memory)

---

## Production Deployment Guide

1. **Generate strong API keys**: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. **Enable TLS**: Set `TLS_ENABLED=true` and provide cert/key files
3. **Configure rate limits** based on expected traffic
4. **Set up log rotation** for the log files
5. **Monitor the `/health` endpoint** with your monitoring system
6. **Set `NODE_ENV=production`** for optimized logging
7. **Use Docker Compose** for orchestration

---

## Disaster Recovery

- **Database**: SQLite WAL mode ensures crash recovery. Back up the `data/` directory regularly.
- **Logs**: Rotate and archive the `logs/` directory.
- **Configuration**: Store `.env` securely (e.g., in a secrets manager).
- **Rollback**: Use Docker image tags for version pinning.

---

## Project Structure

```
├── src/
│   ├── index.ts                 # Entry point
│   ├── config/                  # Configuration management
│   ├── logging/                 # Structured logging + audit
│   ├── database/                # SQLite DB + seed script
│   ├── security/                # Auth, RBAC, rate limiting
│   ├── cache/                   # LRU cache with TTL
│   ├── resilience/              # Circuit breaker
│   ├── monitoring/              # Metrics + health checks
│   ├── resources/               # MCP resources (customers, orders, tickets, products)
│   ├── tools/                   # MCP tools (create ticket, update order, etc.)
│   └── server/                  # MCP server + HTTP health server
├── tests/
│   ├── helpers.ts               # Shared test setup
│   ├── unit/                    # Unit tests
│   └── integration/             # Integration tests
├── docs/                        # Architecture & API documentation
├── Dockerfile                   # Multi-stage Docker build
├── docker-compose.yml           # Production deployment
├── .env.example                 # Environment template
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## License

MIT © DataFlow Solutions
