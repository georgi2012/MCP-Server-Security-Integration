// ============================================
// DataFlow MCP Server - Configuration Module
// ============================================
// Centralized configuration management with validation.

import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

dotenvConfig();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

// Configuration schema with strict validation
const ConfigSchema = z.object({
  nodeEnv: z.enum(['development', 'production', 'test']).default('development'),
  server: z.object({
    name: z.string().default('dataflow-mcp-server'),
    version: z.string().default('1.0.0'),
    port: z.number().int().positive().default(3000),
    host: z.string().default('0.0.0.0'),
  }),
  database: z.object({
    path: z.string().default('./data/dataflow.db'),
  }),
  security: z.object({
    apiKeys: z.array(z.string()).min(1),
    roleMappings: z.map(z.string(), z.string()),
    tls: z.object({
      enabled: z.boolean().default(false),
      certPath: z.string().optional(),
      keyPath: z.string().optional(),
    }),
    rateLimit: z.object({
      windowMs: z.number().default(60000),
      maxRequests: z.number().default(100),
    }),
  }),
  logging: z.object({
    level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),
    filePath: z.string().default('./logs/server.log'),
    auditFilePath: z.string().default('./logs/audit.log'),
  }),
  monitoring: z.object({
    healthCheckIntervalMs: z.number().default(30000),
    metricsEnabled: z.boolean().default(true),
  }),
  cache: z.object({
    ttlSeconds: z.number().default(300),
    maxEntries: z.number().default(1000),
  }),
  circuitBreaker: z.object({
    threshold: z.number().default(5),
    timeoutMs: z.number().default(30000),
    resetMs: z.number().default(60000),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

function parseRoleMappings(raw: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!raw) return map;
  const pairs = raw.split(',');
  for (const pair of pairs) {
    const [key, role] = pair.trim().split(':');
    if (key && role) {
      map.set(key.trim(), role.trim());
    }
  }
  return map;
}

function resolveAbsolutePath(relativePath: string): string {
  if (path.isAbsolute(relativePath)) return relativePath;
  return path.resolve(PROJECT_ROOT, relativePath);
}

export function loadConfig(): Config {
  const env = process.env;

  const rawConfig = {
    nodeEnv: env.NODE_ENV || 'development',
    server: {
      name: env.SERVER_NAME || 'dataflow-mcp-server',
      version: env.SERVER_VERSION || '1.0.0',
      port: parseInt(env.PORT || '3000', 10),
      host: env.HOST || '0.0.0.0',
    },
    database: {
      path: resolveAbsolutePath(env.DATABASE_PATH || './data/dataflow.db'),
    },
    security: {
      apiKeys: (env.API_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean),
      roleMappings: parseRoleMappings(env.ROLE_MAPPINGS),
      tls: {
        enabled: env.TLS_ENABLED === 'true',
        certPath: env.TLS_CERT_PATH ? resolveAbsolutePath(env.TLS_CERT_PATH) : undefined,
        keyPath: env.TLS_KEY_PATH ? resolveAbsolutePath(env.TLS_KEY_PATH) : undefined,
      },
      rateLimit: {
        windowMs: parseInt(env.RATE_LIMIT_WINDOW_MS || '60000', 10),
        maxRequests: parseInt(env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
      },
    },
    logging: {
      level: env.LOG_LEVEL || 'info',
      filePath: resolveAbsolutePath(env.LOG_FILE || './logs/server.log'),
      auditFilePath: resolveAbsolutePath(env.AUDIT_LOG_FILE || './logs/audit.log'),
    },
    monitoring: {
      healthCheckIntervalMs: parseInt(env.HEALTH_CHECK_INTERVAL_MS || '30000', 10),
      metricsEnabled: env.METRICS_ENABLED !== 'false',
    },
    cache: {
      ttlSeconds: parseInt(env.CACHE_TTL_SECONDS || '300', 10),
      maxEntries: parseInt(env.CACHE_MAX_ENTRIES || '1000', 10),
    },
    circuitBreaker: {
      threshold: parseInt(env.CIRCUIT_BREAKER_THRESHOLD || '5', 10),
      timeoutMs: parseInt(env.CIRCUIT_BREAKER_TIMEOUT_MS || '30000', 10),
      resetMs: parseInt(env.CIRCUIT_BREAKER_RESET_MS || '60000', 10),
    },
  };

  return ConfigSchema.parse(rawConfig);
}

// Singleton config instance
let _config: Config | null = null;

export function getConfig(): Config {
  if (!_config) {
    _config = loadConfig();
  }
  return _config;
}

export function resetConfig(): void {
  _config = null;
}
