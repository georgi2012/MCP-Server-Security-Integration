// ============================================
// DataFlow MCP Server - Main Server Class
// ============================================
// The core MCP server implementation with all handlers registered.

import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { getConfig, type Config } from '../config/index.js';
import { getLogger, logAudit } from '../logging/index.js';
import { initDatabase, closeDatabase, getDatabase } from '../database/index.js';
import {
  authenticate,
  checkResourcePermission,
  checkToolPermission,
  filterSensitiveData,
  RateLimiter,
  type AuthContext,
} from '../security/index.js';
import { Cache } from '../cache/index.js';
import { CircuitBreaker, CircuitState } from '../resilience/index.js';
import { metrics, performHealthCheck, type ComponentHealth } from '../monitoring/index.js';
import { listCustomers, getCustomer, searchCustomers } from '../resources/customers.js';
import { listOrders, getOrder } from '../resources/orders.js';
import { listTickets, getTicket } from '../resources/tickets.js';
import { listProducts, getProduct } from '../resources/products.js';
import { createTicket } from '../tools/createTicket.js';
import { updateOrderStatus } from '../tools/updateOrder.js';
import { updateTicket } from '../tools/updateTicket.js';

export class DataFlowMcpServer {
  private mcpServer: McpServer;
  private config: Config;
  private rateLimiter: RateLimiter;
  private dbCircuitBreaker: CircuitBreaker;
  private resourceCache: Cache;

  // Current auth context (set per-session via environment or first call)
  private currentAuth: AuthContext | null = null;

  constructor() {
    this.config = getConfig();
    const logger = getLogger();

    logger.info({ name: this.config.server.name, version: this.config.server.version }, 'Initializing MCP server');

    // Initialize infrastructure
    initDatabase();
    this.rateLimiter = new RateLimiter();
    this.dbCircuitBreaker = new CircuitBreaker({ name: 'database' });
    this.resourceCache = new Cache();

    // Create MCP server
    this.mcpServer = new McpServer({
      name: this.config.server.name,
      version: this.config.server.version,
    });

    // Register all handlers
    this.registerResources();
    this.registerTools();

    logger.info('MCP server initialized successfully');
  }

  /**
   * Authenticate using an API key. Called at startup or per-request.
   */
  setAuth(apiKey: string): boolean {
    const auth = authenticate(apiKey);
    if (!auth) return false;
    this.currentAuth = auth;
    return true;
  }

  /**
   * Get the current authentication context.
   */
  getAuth(): AuthContext {
    if (!this.currentAuth) {
      // Try to authenticate from environment
      const envKey = process.env.MCP_API_KEY || this.config.security.apiKeys[0];
      const auth = authenticate(envKey);
      if (!auth) {
        throw new Error('No valid authentication. Set MCP_API_KEY environment variable.');
      }
      this.currentAuth = auth;
    }
    return this.currentAuth;
  }

  /**
   * Enforce rate limiting for the current user.
   */
  private enforceRateLimit(): void {
    const auth = this.getAuth();
    const result = this.rateLimiter.consume(auth.userId);
    if (!result.allowed) {
      metrics.recordError('rate_limited');
      throw new Error(`Rate limit exceeded. Try again in ${result.resetMs}ms.`);
    }
  }

  // ========================================
  // RESOURCE REGISTRATION
  // ========================================

  private registerResources(): void {
    const logger = getLogger();

    // --- Customer list resource ---
    this.mcpServer.resource(
      'customers-list',
      'customers://list',
      {
        description: 'List all customers in the system',
        mimeType: 'application/json',
      },
      async (uri) => {
        this.enforceRateLimit();
        const auth = this.getAuth();
        metrics.incrementCounter('resource_requests');

        try {
          const customers = await this.dbCircuitBreaker.execute(async () => listCustomers(auth));
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(customers, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_customers_list');
          throw error;
        }
      }
    );

    // --- Single customer resource ---
    this.mcpServer.resource(
      'customer-by-id',
      new ResourceTemplate('customers://customer/{customerId}', { list: undefined }),
      {
        description: 'Get a customer by ID',
        mimeType: 'application/json',
      },
      async (uri, variables) => {
        this.enforceRateLimit();
        const auth = this.getAuth();
        const customerId = variables.customerId as string;

        try {
          const customer = await this.dbCircuitBreaker.execute(async () => getCustomer(auth, customerId));
          if (!customer) {
            return { contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'Customer not found' }] };
          }
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(customer, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_customer_read');
          throw error;
        }
      }
    );

    // --- Orders list resource ---
    this.mcpServer.resource(
      'orders-list',
      'orders://list',
      {
        description: 'List all orders',
        mimeType: 'application/json',
      },
      async (uri) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        try {
          const orders = await this.dbCircuitBreaker.execute(async () => listOrders(auth));
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(orders, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_orders_list');
          throw error;
        }
      }
    );

    // --- Single order resource ---
    this.mcpServer.resource(
      'order-by-id',
      new ResourceTemplate('orders://order/{orderId}', { list: undefined }),
      {
        description: 'Get an order by ID',
        mimeType: 'application/json',
      },
      async (uri, variables) => {
        this.enforceRateLimit();
        const auth = this.getAuth();
        const orderId = variables.orderId as string;

        try {
          const order = await this.dbCircuitBreaker.execute(async () => getOrder(auth, orderId));
          if (!order) {
            return { contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'Order not found' }] };
          }
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(order, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_order_read');
          throw error;
        }
      }
    );

    // --- Tickets list resource ---
    this.mcpServer.resource(
      'tickets-list',
      'tickets://list',
      {
        description: 'List all support tickets',
        mimeType: 'application/json',
      },
      async (uri) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        try {
          const tickets = await this.dbCircuitBreaker.execute(async () => listTickets(auth));
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(tickets, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_tickets_list');
          throw error;
        }
      }
    );

    // --- Single ticket resource ---
    this.mcpServer.resource(
      'ticket-by-id',
      new ResourceTemplate('tickets://ticket/{ticketId}', { list: undefined }),
      {
        description: 'Get a support ticket by ID',
        mimeType: 'application/json',
      },
      async (uri, variables) => {
        this.enforceRateLimit();
        const auth = this.getAuth();
        const ticketId = variables.ticketId as string;

        try {
          const ticket = await this.dbCircuitBreaker.execute(async () => getTicket(auth, ticketId));
          if (!ticket) {
            return { contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'Ticket not found' }] };
          }
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(ticket, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_ticket_read');
          throw error;
        }
      }
    );

    // --- Products list resource ---
    this.mcpServer.resource(
      'products-list',
      'products://list',
      {
        description: 'List all products',
        mimeType: 'application/json',
      },
      async (uri) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        try {
          const products = await this.dbCircuitBreaker.execute(async () => listProducts(auth));
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(products, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_products_list');
          throw error;
        }
      }
    );

    // --- Single product resource ---
    this.mcpServer.resource(
      'product-by-id',
      new ResourceTemplate('products://product/{productId}', { list: undefined }),
      {
        description: 'Get a product by ID',
        mimeType: 'application/json',
      },
      async (uri, variables) => {
        this.enforceRateLimit();
        const auth = this.getAuth();
        const productId = variables.productId as string;

        try {
          const product = await this.dbCircuitBreaker.execute(async () => getProduct(auth, productId));
          if (!product) {
            return { contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'Product not found' }] };
          }
          return {
            contents: [{
              uri: uri.href,
              mimeType: 'application/json',
              text: JSON.stringify(product, null, 2),
            }],
          };
        } catch (error) {
          metrics.recordError('resource_product_read');
          throw error;
        }
      }
    );

    logger.info('All resources registered');
  }

  // ========================================
  // TOOL REGISTRATION
  // ========================================

  private registerTools(): void {
    const logger = getLogger();

    // --- Create Support Ticket ---
    this.mcpServer.tool(
      'create_ticket',
      'Create a new customer support ticket',
      {
        customerId: z.string().describe('The customer ID'),
        orderId: z.string().optional().describe('Related order ID (optional)'),
        subject: z.string().describe('Ticket subject'),
        description: z.string().describe('Ticket description'),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().describe('Ticket priority'),
      },
      async (params) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        const result = await this.dbCircuitBreaker.execute(async () =>
          createTicket(auth, {
            customerId: params.customerId,
            orderId: params.orderId,
            subject: params.subject,
            description: params.description,
            priority: params.priority || 'medium',
          })
        );

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(result, null, 2),
          }],
          isError: !result.success,
        };
      }
    );

    // --- Update Order Status ---
    this.mcpServer.tool(
      'update_order_status',
      'Update the status of an order (with state machine validation)',
      {
        orderId: z.string().describe('The order ID to update'),
        newStatus: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']).describe('The new status'),
        trackingNumber: z.string().optional().describe('Tracking number (when shipping)'),
        reason: z.string().optional().describe('Reason for status change'),
      },
      async (params) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        const result = await this.dbCircuitBreaker.execute(async () =>
          updateOrderStatus(auth, {
            orderId: params.orderId,
            newStatus: params.newStatus,
            trackingNumber: params.trackingNumber,
            reason: params.reason,
          })
        );

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(result, null, 2),
          }],
          isError: !result.success,
        };
      }
    );

    // --- Update Ticket ---
    this.mcpServer.tool(
      'update_ticket',
      'Update a support ticket (status, priority, assignment, resolution)',
      {
        ticketId: z.string().describe('The ticket ID to update'),
        status: z.enum(['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']).optional().describe('New status'),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().describe('New priority'),
        assignedTo: z.string().optional().describe('Agent to assign to'),
        resolution: z.string().optional().describe('Resolution notes'),
      },
      async (params) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        const result = await this.dbCircuitBreaker.execute(async () =>
          updateTicket(auth, {
            ticketId: params.ticketId,
            status: params.status,
            priority: params.priority,
            assignedTo: params.assignedTo,
            resolution: params.resolution,
          })
        );

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(result, null, 2),
          }],
          isError: !result.success,
        };
      }
    );

    // --- Search Customers ---
    this.mcpServer.tool(
      'search_customers',
      'Search for customers by name or email',
      {
        query: z.string().describe('Search query (name or email)'),
      },
      async (params) => {
        this.enforceRateLimit();
        const auth = this.getAuth();

        try {
          const results = await this.dbCircuitBreaker.execute(async () =>
            searchCustomers(auth, params.query)
          );

          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({ success: true, results, count: results.length }, null, 2),
            }],
          };
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'Search failed';
          return {
            content: [{ type: 'text' as const, text: JSON.stringify({ success: false, message: msg }) }],
            isError: true,
          };
        }
      }
    );

    logger.info('All tools registered');
  }

  // ========================================
  // HEALTH & MONITORING
  // ========================================

  getHealthStatus() {
    return performHealthCheck({
      database: () => {
        try {
          const db = getDatabase();
          const start = Date.now();
          db.prepare('SELECT 1').get();
          return { status: 'healthy' as const, latencyMs: Date.now() - start };
        } catch {
          return { status: 'unhealthy' as const, message: 'Database unreachable' };
        }
      },
      cache: () => {
        const stats = this.resourceCache.getStats();
        return { status: 'healthy' as const, message: `${stats.size} entries, ${(stats.hitRate * 100).toFixed(1)}% hit rate` };
      },
      circuitBreakers: () => {
        const dbStatus = this.dbCircuitBreaker.getStatus();
        if (dbStatus.state === CircuitState.OPEN) {
          return { status: 'unhealthy' as const, message: `DB circuit breaker OPEN (${dbStatus.failureCount} failures)` };
        }
        if (dbStatus.state === CircuitState.HALF_OPEN) {
          return { status: 'degraded' as const, message: 'DB circuit breaker half-open (recovering)' };
        }
        return { status: 'healthy' as const };
      },
    });
  }

  getMetrics() {
    return {
      ...metrics.getMetrics(),
      rateLimiter: this.rateLimiter.getStats(),
      cache: this.resourceCache.getStats(),
      circuitBreakers: {
        database: this.dbCircuitBreaker.getStatus(),
      },
    };
  }

  // ========================================
  // SERVER LIFECYCLE
  // ========================================

  /**
   * Start the MCP server using stdio transport.
   */
  async start(): Promise<void> {
    const logger = getLogger();
    logger.info('Starting MCP server with stdio transport');

    const transport = new StdioServerTransport();
    await this.mcpServer.connect(transport);

    logger.info({ name: this.config.server.name }, 'MCP server is running');
  }

  /**
   * Graceful shutdown.
   */
  async shutdown(): Promise<void> {
    const logger = getLogger();
    logger.info('Shutting down MCP server...');

    this.rateLimiter.destroy();
    this.resourceCache.destroy();
    closeDatabase();

    logger.info('MCP server shut down cleanly');
  }
}
