// ============================================
// DataFlow MCP Server - Logging Module
// ============================================
// Structured logging with pino, including audit log support.

import pino from 'pino';
import fs from 'fs';
import path from 'path';
import { getConfig } from '../config/index.js';

function ensureDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

let _logger: pino.Logger | null = null;
let _auditLogger: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (_logger) return _logger;

  const config = getConfig();
  ensureDir(config.logging.filePath);

  const targets: pino.TransportTargetOptions[] = [
    {
      target: 'pino-pretty',
      options: { colorize: true },
      level: config.logging.level,
    },
  ];

  // In production, also log to file
  if (config.nodeEnv === 'production') {
    targets.push({
      target: 'pino/file',
      options: { destination: config.logging.filePath, mkdir: true },
      level: config.logging.level,
    });
  }

  _logger = pino({
    name: config.server.name,
    level: config.logging.level,
    transport: {
      targets,
    },
  });

  return _logger;
}

export function getAuditLogger(): pino.Logger {
  if (_auditLogger) return _auditLogger;

  const config = getConfig();
  ensureDir(config.logging.auditFilePath);

  _auditLogger = pino({
    name: `${config.server.name}-audit`,
    level: 'info',
    transport: {
      targets: [
        {
          target: 'pino/file',
          options: { destination: config.logging.auditFilePath, mkdir: true },
          level: 'info',
        },
        {
          target: 'pino-pretty',
          options: { colorize: true },
          level: 'info',
        },
      ],
    },
  });

  return _auditLogger;
}

export interface AuditEntry {
  timestamp: string;
  action: string;
  userId: string;
  role: string;
  resource?: string;
  tool?: string;
  params?: Record<string, unknown>;
  result: 'success' | 'failure' | 'denied';
  details?: string;
  ip?: string;
  duration?: number;
}

export function logAudit(entry: AuditEntry): void {
  const auditLogger = getAuditLogger();
  auditLogger.info(entry, `AUDIT: ${entry.action} by ${entry.userId} [${entry.role}] - ${entry.result}`);
}

export function resetLoggers(): void {
  _logger = null;
  _auditLogger = null;
}
