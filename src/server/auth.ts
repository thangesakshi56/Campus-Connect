import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, DEFAULT_TENANT_ID } from './db.ts';
import type { AdminRole } from '../types.ts';

export const SESSION_TIMEOUT_MINUTES = 30;
const SESSION_MAX_HOURS = 8;

const ROLE_WEIGHT: Record<AdminRole, number> = {
  content_editor: 1,
  campus_admin: 2,
  super_admin: 3,
};

export interface AuthenticatedRequest extends Request {
  tenantId: string;
  correlationId: string;
  adminUser?: {
    id: string;
    email: string;
    full_name: string;
    role: AdminRole;
    sessionId: string;
  };
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function verifyEnvPasscode(candidate: string): boolean {
  const configured = (process.env.ADMIN_PASSCODE || '').trim();
  if (!configured) return false;
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const configuredDigest = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(candidateDigest, configuredDigest);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isBootstrapRequired(tenantId: string): boolean {
  const envPasscodeSet = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  if (envPasscodeSet) return false;
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM admin_users WHERE tenant_id = ? AND status = 'active'")
    .get(tenantId) as { cnt: number };
  return row.cnt === 0;
}

export function createSession(
  tenantId: string,
  user: { id: string; email: string; full_name: string; role: AdminRole }
): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_HOURS * 60 * 60 * 1000).toISOString();
  const sessionId = `sess_${crypto.randomUUID()}`;

  db.prepare(`
    INSERT INTO admin_sessions (id, tenant_id, user_id, email, full_name, role, token_hash, expires_at, last_active_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    tenantId,
    user.id,
    user.email,
    user.full_name,
    user.role,
    tokenHash,
    expiresAt,
    now.toISOString(),
    now.toISOString()
  );

  return { token, expiresAt };
}

export function logAuditEvent(params: {
  tenantId: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  entityCode?: string | null;
  beforeSummary?: string | null;
  afterSummary?: string | null;
  reason?: string | null;
  result: 'success' | 'denied' | 'failure';
  correlationId: string;
}): void {
  db.prepare(`
    INSERT INTO audit_events (
      id, tenant_id, actor_id, actor_email, actor_role, action, entity_type, entity_id,
      entity_code, before_summary, after_summary, reason, result, correlation_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `aud_${crypto.randomUUID()}`,
    params.tenantId,
    params.actorId,
    params.actorEmail,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    params.entityCode ?? null,
    params.beforeSummary ?? null,
    params.afterSummary ?? null,
    params.reason ?? null,
    params.result,
    params.correlationId,
    new Date().toISOString()
  );
}

// Simple sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(bucketKey, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return true;
}

export function resolveTenantContext(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  authReq.correlationId = `req_${crypto.randomUUID().slice(0, 12)}`;
  // Server-side tenant resolution: never trust client-supplied tenant_id headers or query params.
  const host = (req.hostname || '').toLowerCase();
  const tenant = db
    .prepare("SELECT id FROM tenants WHERE (primary_domain = ? OR slug = 'main-campus') AND status = 'active' ORDER BY CASE WHEN primary_domain = ? THEN 0 ELSE 1 END LIMIT 1")
    .get(host, host) as { id: string } | undefined;
  authReq.tenantId = tenant?.id || DEFAULT_TENANT_ID;
  next();
}

export function requireAdminAuth(minRole: AdminRole = 'content_editor') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }

    const tokenHash = hashToken(token);
    const session = db
      .prepare('SELECT * FROM admin_sessions WHERE token_hash = ? AND tenant_id = ?')
      .get(tokenHash, authReq.tenantId) as
      | {
          id: string;
          tenant_id: string;
          user_id: string;
          email: string;
          full_name: string;
          role: AdminRole;
          expires_at: string;
          last_active_at: string;
        }
      | undefined;

    if (!session) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }

    const now = Date.now();
    const expiresMs = Date.parse(session.expires_at);
    const lastActiveMs = Date.parse(session.last_active_at);
    const inactivityLimitMs = SESSION_TIMEOUT_MINUTES * 60 * 1000;

    if (now > expiresMs || now - lastActiveMs > inactivityLimitMs) {
      db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(session.id);
      logAuditEvent({
        tenantId: authReq.tenantId,
        actorId: session.user_id,
        actorEmail: session.email,
        actorRole: session.role,
        action: 'auth.session_expired',
        entityType: 'session',
        entityId: session.id,
        reason: 'Inactivity timeout or session expiry',
        result: 'failure',
        correlationId: authReq.correlationId,
      });
      res.status(401).json({ error: 'Your admin session expired due to inactivity. Please re-authenticate.' });
      return;
    }

    // Sliding activity timestamp update
    db.prepare('UPDATE admin_sessions SET last_active_at = ? WHERE id = ?').run(new Date(now).toISOString(), session.id);

    if (ROLE_WEIGHT[session.role] < ROLE_WEIGHT[minRole]) {
      logAuditEvent({
        tenantId: authReq.tenantId,
        actorId: session.user_id,
        actorEmail: session.email,
        actorRole: session.role,
        action: 'auth.forbidden_action',
        entityType: 'endpoint',
        entityId: req.path,
        reason: `Requires ${minRole}`,
        result: 'denied',
        correlationId: authReq.correlationId,
      });
      res.status(403).json({ error: `Permission denied. This action requires ${minRole.replace('_', ' ')} privileges.` });
      return;
    }

    authReq.adminUser = {
      id: session.user_id,
      email: session.email,
      full_name: session.full_name,
      role: session.role,
      sessionId: session.id,
    };
    next();
  };
}
