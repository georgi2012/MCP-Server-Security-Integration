// ============================================
// DataFlow MCP Server - HTTP Health & Metrics Server
// ============================================
// Express server for health checks, metrics, and monitoring dashboard.

import express from 'express';
import helmet from 'helmet';
import fs from 'fs';
import https from 'https';
import { getConfig } from '../config/index.js';
import { getLogger } from '../logging/index.js';
import type { DataFlowMcpServer } from './mcpServer.js';

export function createHealthServer(mcpServer: DataFlowMcpServer): express.Express {
  const config = getConfig();
  const logger = getLogger();
  const app = express();

  // Security middleware
  app.use(helmet());
  app.use(express.json());

  // --- Health Check Endpoint ---
  app.get('/health', (_req, res) => {
    const health = mcpServer.getHealthStatus();
    const statusCode = health.status === 'healthy' ? 200 : health.status === 'degraded' ? 200 : 503;
    res.status(statusCode).json(health);
  });

  // --- Liveness Probe (Kubernetes-style) ---
  app.get('/health/live', (_req, res) => {
    res.status(200).json({ status: 'alive', timestamp: new Date().toISOString() });
  });

  // --- Readiness Probe ---
  app.get('/health/ready', (_req, res) => {
    const health = mcpServer.getHealthStatus();
    if (health.status === 'unhealthy') {
      res.status(503).json({ status: 'not ready', checks: health.checks });
    } else {
      res.status(200).json({ status: 'ready', checks: health.checks });
    }
  });

  // --- Metrics Endpoint ---
  app.get('/metrics', (_req, res) => {
    const metricsData = mcpServer.getMetrics();
    res.json(metricsData);
  });

  // --- Monitoring Dashboard (simple HTML) ---
  app.get('/dashboard', (_req, res) => {
    const health = mcpServer.getHealthStatus();
    const metricsData = mcpServer.getMetrics();

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DataFlow MCP Server - Dashboard</title>
  <meta http-equiv="refresh" content="10">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #e2e8f0; padding: 2rem; }
    h1 { color: #38bdf8; margin-bottom: 1.5rem; }
    h2 { color: #94a3b8; margin: 1.5rem 0 0.75rem; font-size: 1rem; text-transform: uppercase; letter-spacing: 0.1em; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1rem; }
    .card { background: #1e293b; border-radius: 0.75rem; padding: 1.25rem; border: 1px solid #334155; }
    .card-title { font-size: 0.875rem; color: #94a3b8; margin-bottom: 0.5rem; }
    .card-value { font-size: 1.5rem; font-weight: bold; }
    .status-healthy { color: #4ade80; }
    .status-degraded { color: #fbbf24; }
    .status-unhealthy { color: #f87171; }
    .metric-row { display: flex; justify-content: space-between; padding: 0.375rem 0; border-bottom: 1px solid #334155; }
    .metric-label { color: #94a3b8; }
    pre { background: #0f172a; padding: 1rem; border-radius: 0.5rem; overflow-x: auto; font-size: 0.8rem; }
  </style>
</head>
<body>
  <h1>📊 DataFlow MCP Server</h1>

  <h2>Health Status</h2>
  <div class="grid">
    <div class="card">
      <div class="card-title">Overall Status</div>
      <div class="card-value status-${health.status}">${health.status.toUpperCase()}</div>
    </div>
    <div class="card">
      <div class="card-title">Uptime</div>
      <div class="card-value">${(health.uptime / 1000).toFixed(0)}s</div>
    </div>
    ${Object.entries(health.checks).map(([name, check]) => `
    <div class="card">
      <div class="card-title">${name}</div>
      <div class="card-value status-${(check as any).status}">${(check as any).status.toUpperCase()}</div>
      ${(check as any).message ? `<div style="color:#94a3b8;font-size:0.8rem;margin-top:0.25rem;">${(check as any).message}</div>` : ''}
    </div>`).join('')}
  </div>

  <h2>Metrics</h2>
  <div class="card">
    <pre>${JSON.stringify(metricsData, null, 2)}</pre>
  </div>

  <p style="margin-top:2rem;color:#64748b;font-size:0.75rem;">Auto-refreshes every 10 seconds. Last updated: ${new Date().toISOString()}</p>
</body>
</html>`;

    res.type('html').send(html);
  });

  return app;
}

/**
 * Start the HTTP health server.
 */
export function startHealthServer(app: express.Express): void {
  const config = getConfig();
  const logger = getLogger();
  const port = config.server.port;

  if (config.security.tls.enabled && config.security.tls.certPath && config.security.tls.keyPath) {
    try {
      const cert = fs.readFileSync(config.security.tls.certPath);
      const key = fs.readFileSync(config.security.tls.keyPath);
      const server = https.createServer({ cert, key }, app);
      server.listen(port, config.server.host, () => {
        logger.info({ port, host: config.server.host, tls: true }, 'HTTPS health server started');
      });
      return;
    } catch (error) {
      logger.warn({ error }, 'Failed to start HTTPS server, falling back to HTTP');
    }
  }

  app.listen(port, config.server.host, () => {
    logger.info({ port, host: config.server.host }, 'HTTP health server started');
  });
}
