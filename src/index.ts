// ============================================
// DataFlow MCP Server - Entry Point
// ============================================
// Production-ready MCP server for e-commerce customer service AI.

import { DataFlowMcpServer, createHealthServer, startHealthServer } from './server/index.js';
import { getLogger } from './logging/index.js';

async function main(): Promise<void> {
  const logger = getLogger();

  // Handle graceful shutdown
  const server = new DataFlowMcpServer();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Received shutdown signal');
    await server.shutdown();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Handle uncaught errors
  process.on('uncaughtException', (error) => {
    logger.fatal({ error: error.message, stack: error.stack }, 'Uncaught exception');
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.fatal({ reason }, 'Unhandled rejection');
    process.exit(1);
  });

  try {
    // Start the HTTP health/metrics server
    const healthApp = createHealthServer(server);
    startHealthServer(healthApp);

    // Start the MCP server (stdio transport)
    await server.start();
  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
}

main();
