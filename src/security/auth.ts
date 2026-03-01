// ============================================
// DataFlow MCP Server - Authentication & Authorization
// ============================================
// API key auth with RBAC, permission checking, and secure error handling.

import { getConfig } from '../config/index.js';
import { getLogger, logAudit } from '../logging/index.js';

/**
 * Roles and their permissions.
 * - admin: Full access to all resources and tools.
 * - support: Can read all resources, manage tickets and orders.
 * - viewer: Read-only access to non-sensitive resources.
 */
export const ROLE_PERMISSIONS: Record<string, RolePermissions> = {
  admin: {
    resources: {
      'customer': ['read', 'list'],
      'order': ['read', 'list'],
      'support-ticket': ['read', 'list'],
      'product': ['read', 'list'],
    },
    tools: ['create_ticket', 'update_order_status', 'update_ticket', 'search_customers'],
    canViewSensitiveData: true,
  },
  support: {
    resources: {
      'customer': ['read', 'list'],
      'order': ['read', 'list'],
      'support-ticket': ['read', 'list'],
      'product': ['read', 'list'],
    },
    tools: ['create_ticket', 'update_order_status', 'update_ticket', 'search_customers'],
    canViewSensitiveData: false,
  },
  viewer: {
    resources: {
      'customer': ['list'],
      'order': ['list'],
      'support-ticket': ['list'],
      'product': ['read', 'list'],
    },
    tools: ['search_customers'],
    canViewSensitiveData: false,
  },
};

export interface RolePermissions {
  resources: Record<string, string[]>;
  tools: string[];
  canViewSensitiveData: boolean;
}

export interface AuthContext {
  apiKey: string;
  userId: string;
  role: string;
  permissions: RolePermissions;
}

/**
 * Authenticate an API key and return the auth context.
 * Returns null if authentication fails (does NOT leak why).
 */
export function authenticate(apiKey: string | undefined): AuthContext | null {
  const logger = getLogger();

  if (!apiKey) {
    logger.warn('Authentication attempt with missing API key');
    return null;
  }

  const config = getConfig();

  // Check if API key is valid
  if (!config.security.apiKeys.includes(apiKey)) {
    logger.warn({ maskedKey: maskApiKey(apiKey) }, 'Authentication failed: invalid API key');
    logAudit({
      timestamp: new Date().toISOString(),
      action: 'authenticate',
      userId: 'unknown',
      role: 'none',
      result: 'failure',
      details: 'Invalid API key',
    });
    return null;
  }

  // Get role for this API key
  const role = config.security.roleMappings.get(apiKey);
  if (!role) {
    logger.warn({ maskedKey: maskApiKey(apiKey) }, 'Authentication failed: no role mapping');
    return null;
  }

  const permissions = ROLE_PERMISSIONS[role];
  if (!permissions) {
    logger.warn({ role }, 'Authentication failed: unknown role');
    return null;
  }

  const userId = deriveUserId(apiKey);

  logger.debug({ userId, role }, 'Authentication successful');
  logAudit({
    timestamp: new Date().toISOString(),
    action: 'authenticate',
    userId,
    role,
    result: 'success',
  });

  return { apiKey, userId, role, permissions };
}

/**
 * Check if an auth context has permission for a resource action.
 */
export function checkResourcePermission(
  auth: AuthContext,
  resourceType: string,
  action: string,
): boolean {
  const perms = auth.permissions.resources[resourceType];
  if (!perms || !perms.includes(action)) {
    logAudit({
      timestamp: new Date().toISOString(),
      action: `resource:${action}`,
      userId: auth.userId,
      role: auth.role,
      resource: resourceType,
      result: 'denied',
      details: `Permission denied for ${action} on ${resourceType}`,
    });
    return false;
  }
  return true;
}

/**
 * Check if an auth context has permission to use a tool.
 */
export function checkToolPermission(auth: AuthContext, toolName: string): boolean {
  if (!auth.permissions.tools.includes(toolName)) {
    logAudit({
      timestamp: new Date().toISOString(),
      action: `tool:${toolName}`,
      userId: auth.userId,
      role: auth.role,
      tool: toolName,
      result: 'denied',
      details: `Permission denied for tool ${toolName}`,
    });
    return false;
  }
  return true;
}

/**
 * Filter sensitive fields from data based on permissions.
 */
export function filterSensitiveData(
  data: Record<string, unknown>,
  auth: AuthContext,
): Record<string, unknown> {
  if (auth.permissions.canViewSensitiveData) {
    return data;
  }

  const sensitiveFields = ['email', 'phone', 'shipping_address'];
  const filtered = { ...data };

  for (const field of sensitiveFields) {
    if (field in filtered) {
      filtered[field] = maskField(String(filtered[field]));
    }
  }

  return filtered;
}

/**
 * Mask an API key for logging (show only last 4 chars).
 */
function maskApiKey(key: string): string {
  if (key.length <= 4) return '****';
  return '****' + key.slice(-4);
}

/**
 * Derive a user ID from the API key (deterministic, non-reversible display ID).
 */
function deriveUserId(apiKey: string): string {
  return `user_${apiKey.slice(-8)}`;
}

/**
 * Mask a sensitive field value.
 */
function maskField(value: string): string {
  if (value.includes('@')) {
    // Email: show first 2 chars and domain
    const [local, domain] = value.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (value.startsWith('+')) {
    // Phone: show last 4 digits
    return '***-' + value.slice(-4);
  }
  // Default: show first 3 and last 3 chars
  if (value.length > 10) {
    return value.slice(0, 3) + '***' + value.slice(-3);
  }
  return '***';
}
