import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase } from './src/server/db.ts';
import {
  type AuthenticatedRequest,
  SESSION_TIMEOUT_MINUTES,
  checkRateLimit,
  createSession,
  hashPassword,
  hashToken,
  isBootstrapRequired,
  logAuditEvent,
  requireAdminAuth,
  resolveTenantContext,
  verifyEnvPasscode,
  verifyPassword,
} from './src/server/auth.ts';
import type { AdminRole, RouteStep } from './src/types.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be a valid TCP port number.');
}
const trustProxyHops = process.env.TRUST_PROXY_HOPS === undefined
  ? process.env.NODE_ENV === 'production' ? 1 : 0
  : Number(process.env.TRUST_PROXY_HOPS);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative whole number.');
}

// Cloud Run and similar hosts add one trusted proxy hop. Local development is direct.
app.set('trust proxy', trustProxyHops);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (_req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(resolveTenantContext);
app.use(express.json({ limit: '256kb', strict: true }));

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function readPendingLocationChanges(row: Record<string, unknown>): { data: Record<string, unknown>; routes: Array<Record<string, unknown>> | null } | null {
  if (typeof row.pending_changes_json !== 'string') return null;
  try {
    const parsed = JSON.parse(row.pending_changes_json) as { data?: unknown; routes?: unknown };
    if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) return null;
    return {
      data: parsed.data as Record<string, unknown>,
      routes: Array.isArray(parsed.routes) ? parsed.routes as Array<Record<string, unknown>> : null,
    };
  } catch {
    return null;
  }
}

function adminLocationView(row: Record<string, unknown>): Record<string, unknown> {
  const pending = readPendingLocationChanges(row);
  const {
    pending_changes_json: _pendingChanges,
    draft_version: _draftVersion,
    draft_updated_at: _draftUpdatedAt,
    draft_updated_by: _draftUpdatedBy,
    ...stored
  } = row;
  return {
    ...stored,
    ...(pending?.data || {}),
    status: pending ? 'draft' : row.status,
    version: Number(pending ? row.draft_version ?? row.version : row.version),
    updated_at: pending ? row.draft_updated_at || row.updated_at : row.updated_at,
    updated_by: pending ? row.draft_updated_by || row.updated_by : row.updated_by,
    accessibility_verified: Boolean(pending?.data.accessibility_verified ?? row.accessibility_verified),
    is_featured: Boolean(pending?.data.is_featured ?? row.is_featured),
    has_verified_route: pending?.routes !== null && pending?.routes !== undefined
      ? pending.routes.length > 0
      : Boolean(row.has_verified_route),
  };
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  db.prepare('SELECT 1').get();
  res.json({ ok: true, service: 'campus-connect', timestamp: new Date().toISOString() });
});

// ========================
// PUBLIC API ROUTES
// ========================

app.get('/api/public/overview', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const tenant = db.prepare('SELECT name, campus_name FROM tenants WHERE id = ?').get(tenantId) as
    | { name: string; campus_name: string }
    | undefined;

  const categories = db
    .prepare(`
      SELECT c.id, c.slug, c.name, c.description, c.icon,
        COUNT(CASE WHEN l.status IN ('published', 'temporarily_restricted') THEN 1 END) AS count
      FROM categories c
      LEFT JOIN locations l ON l.tenant_id = c.tenant_id AND l.category_slug = c.slug
      WHERE c.tenant_id = ?
      GROUP BY c.id
      ORDER BY c.sort_order ASC
    `)
    .all(tenantId);

  const startingPoints = db
    .prepare('SELECT code, name, landmark, map_x, map_y FROM starting_points WHERE tenant_id = ? ORDER BY sort_order ASC')
    .all(tenantId);

  const activeCountRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM locations WHERE tenant_id = ? AND status IN ('published', 'temporarily_restricted')")
    .get(tenantId) as { cnt: number };

  const today = new Date().toISOString().slice(0, 10);
  const announcements = db
    .prepare(`
      SELECT id, title, message, severity, valid_from, valid_until, status, created_by, created_at
      FROM announcements
      WHERE tenant_id = ? AND status = 'published' AND valid_from <= ? AND valid_until >= ?
      ORDER BY created_at DESC
    `)
    .all(tenantId, today, today);

  res.json({
    campusName: tenant?.campus_name || 'Main Campus',
    totalVerifiedDestinations: activeCountRow.cnt,
    categories,
    startingPoints,
    announcements,
  });
});

app.get('/api/locations', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'all';
  const featuredOnly = req.query.featured === 'true';

  if (
    rawQuery.length > 120 ||
    (category !== 'all' && !['departments', 'labs', 'services', 'facilities'].includes(category)) ||
    (req.query.featured !== undefined && !['true', 'false'].includes(String(req.query.featured)))
  ) {
    res.status(400).json({ error: 'Search filters are invalid or too long.' });
    return;
  }

  const rows = db
    .prepare(`
      SELECT l.*, c.name AS category_name,
        EXISTS(SELECT 1 FROM routes r WHERE r.tenant_id = l.tenant_id AND r.location_id = l.id AND r.is_verified = 1) AS has_verified_route
      FROM locations l
      LEFT JOIN categories c ON c.tenant_id = l.tenant_id AND c.slug = l.category_slug
      WHERE l.tenant_id = ? AND l.status IN ('published', 'temporarily_restricted')
      ORDER BY l.is_featured DESC, l.name ASC
    `)
    .all(tenantId) as Array<Record<string, unknown>>;

  const lowerQ = rawQuery.toLowerCase();
  const filtered = rows
    .filter((row) => {
      if (featuredOnly && !row.is_featured) return false;
      if (category && category !== 'all' && row.category_slug !== category) return false;
      if (!lowerQ) return true;
      const hay = [
        row.code,
        row.name,
        row.aliases,
        row.building,
        row.floor_room || '',
        row.short_summary,
        row.category_name || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(lowerQ);
    })
    .map((row) => {
      let score = 0;
      if (lowerQ) {
        const code = String(row.code || '').toLowerCase();
        const name = String(row.name || '').toLowerCase();
        const aliases = String(row.aliases || '').toLowerCase();
        if (code === lowerQ) score += 100;
        else if (code.includes(lowerQ)) score += 60;
        if (name === lowerQ) score += 90;
        else if (name.startsWith(lowerQ)) score += 55;
        else if (name.includes(lowerQ)) score += 40;
        if (aliases.includes(lowerQ)) score += 25;
      } else {
        score = row.is_featured ? 10 : 0;
      }
      return {
        ...row,
        name: String(row.name || ''),
        accessibility_verified: Boolean(row.accessibility_verified),
        is_featured: Boolean(row.is_featured),
        has_verified_route: Boolean(row.has_verified_route),
        _score: score,
      };
    });

  if (lowerQ) {
    filtered.sort((a, b) => b._score - a._score || a.name.localeCompare(b.name));
  }

  res.json({
    items: filtered.map((item) => {
      const {
        _score: _score,
        pending_changes_json: _pendingChanges,
        draft_version: _draftVersion,
        draft_updated_at: _draftUpdatedAt,
        draft_updated_by: _draftUpdatedBy,
        ...rest
      } = item as Record<string, unknown>;
      return rest;
    }),
    total: filtered.length,
  });
});

app.get('/api/locations/:slugOrId', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const slugOrId = String(req.params.slugOrId || '').trim();

  const row = db
    .prepare(`
      SELECT l.*, c.name AS category_name
      FROM locations l
      LEFT JOIN categories c ON c.tenant_id = l.tenant_id AND c.slug = l.category_slug
      WHERE l.tenant_id = ? AND (l.slug = ? OR l.id = ? OR LOWER(l.code) = LOWER(?))
      LIMIT 1
    `)
    .get(tenantId, slugOrId, slugOrId, slugOrId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Destination not found in the campus directory.' });
    return;
  }

  if (row.status === 'inactive' || row.status === 'draft') {
    res.status(410).json({
      unavailable: true,
      name: row.name,
      code: row.code,
      error: 'This destination is currently inactive or unavailable in the public directory.',
    });
    return;
  }

  const {
    pending_changes_json: _pendingChanges,
    draft_version: _draftVersion,
    draft_updated_at: _draftUpdatedAt,
    draft_updated_by: _draftUpdatedBy,
    ...publicLocation
  } = row;

  const routes = db
    .prepare(`
      SELECT r.*, sp.name AS start_point_name
      FROM routes r
      LEFT JOIN starting_points sp ON sp.tenant_id = r.tenant_id AND sp.code = r.start_point_code
      WHERE r.tenant_id = ? AND r.location_id = ? AND r.is_verified = 1
    `)
    .all(tenantId, row.id) as Array<Record<string, unknown>>;

  res.json({
    location: {
      ...publicLocation,
      accessibility_verified: Boolean(row.accessibility_verified),
      is_featured: Boolean(row.is_featured),
      has_verified_route: routes.length > 0,
    },
    routes: routes.map((rt) => ({
      id: rt.id,
      location_id: rt.location_id,
      start_point_code: rt.start_point_code,
      start_point_name: rt.start_point_name || rt.start_point_code,
      estimated_minutes: rt.estimated_minutes,
      distance_meters: rt.distance_meters,
      steps: JSON.parse(String(rt.steps_json || '[]')) as RouteStep[],
      is_verified: Boolean(rt.is_verified),
      updated_at: rt.updated_at,
    })),
  });
});

app.post('/api/reports', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const ip = getClientIp(req);

  if (!checkRateLimit(`report:${ip}`, 8, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many issue reports submitted recently. Please wait a few minutes before submitting another.' });
    return;
  }

  const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
  if (idempotencyKey.length > 128) {
    res.status(400).json({ error: 'Idempotency key must be 128 characters or fewer.' });
    return;
  }
  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT response_status, response_body FROM idempotency_keys WHERE key = ? AND tenant_id = ?')
      .get(idempotencyKey, tenantId) as { response_status: number; response_body: string } | undefined;
    if (existing) {
      res.status(existing.response_status).json(JSON.parse(existing.response_body));
      return;
    }
  }

  const issueType = typeof req.body?.issue_type === 'string' ? req.body.issue_type.trim() : '';
  const destinationName = typeof req.body?.destination_name === 'string' ? req.body.destination_name.trim() : '';
  const destinationId = typeof req.body?.destination_id === 'string' ? req.body.destination_id.trim() : null;
  const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';
  const reporterEmail = typeof req.body?.reporter_email === 'string' ? req.body.reporter_email.trim() : null;

  if (!['incorrect', 'missing', 'blocked'].includes(issueType)) {
    res.status(400).json({ error: 'Select a valid issue type.' });
    return;
  }
  if (!destinationName || destinationName.length > 140) {
    res.status(400).json({ error: 'Enter a destination name (maximum 140 characters).' });
    return;
  }
  if (destinationId && !db.prepare('SELECT 1 FROM locations WHERE tenant_id = ? AND id = ?').get(tenantId, destinationId)) {
    res.status(400).json({ error: 'Select a destination from this campus or leave the destination link blank.' });
    return;
  }
  if (!details || details.length < 5 || details.length > 500) {
    res.status(400).json({ error: 'Provide concise issue details between 5 and 500 characters.' });
    return;
  }
  if (reporterEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail) || reporterEmail.length > 160)) {
    res.status(400).json({ error: 'Enter a valid email address or leave the optional field blank.' });
    return;
  }

  // Duplicate detection within 15 minutes (without exposing moderation internals)
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const duplicate = db
    .prepare(`
      SELECT id FROM issue_reports
      WHERE tenant_id = ? AND LOWER(destination_name) = LOWER(?) AND issue_type = ? AND LOWER(details) = LOWER(?) AND created_at >= ?
      LIMIT 1
    `)
    .get(tenantId, destinationName, issueType, details, cutoff) as { id: string } | undefined;

  if (duplicate) {
    const payload = { ok: true, id: duplicate.id, message: 'Report received for review.' };
    res.status(201).json(payload);
    return;
  }

  const id = `rep_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO issue_reports (id, tenant_id, destination_id, destination_name, issue_type, details, reporter_email, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?)
  `).run(id, tenantId, destinationId, destinationName, issueType, details, reporterEmail || null, now, now);

  const responsePayload = { ok: true, id, message: 'Report submitted for review.' };
  if (idempotencyKey) {
    db.prepare('INSERT OR IGNORE INTO idempotency_keys (key, tenant_id, response_status, response_body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(idempotencyKey, tenantId, 201, JSON.stringify(responsePayload), now);
  }

  res.status(201).json(responsePayload);
});

app.post('/api/analytics/event', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const eventName = typeof req.body?.event_name === 'string' ? req.body.event_name.trim() : '';
  const sessionId = typeof req.body?.session_id === 'string' ? req.body.session_id.trim().slice(0, 64) : 'anon';
  const allowedEvents = new Set([
    'landing_viewed',
    'search_submitted',
    'search_results_shown',
    'destination_selected',
    'directions_requested',
    'directions_viewed',
    'issue_report_submitted',
    'client_error_shown',
  ]);

  if (!allowedEvents.has(eventName)) {
    res.status(204).end();
    return;
  }

  const safeProps = req.body?.properties && typeof req.body.properties === 'object' ? req.body.properties : {};
  db.prepare(`
    INSERT INTO analytics_events (id, tenant_id, event_name, session_id, properties_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(`evt_${crypto.randomUUID()}`, tenantId, eventName, sessionId, JSON.stringify(safeProps).slice(0, 1024), new Date().toISOString());

  res.status(204).end();
});

// ========================
// ADMIN AUTH ROUTES
// ========================

app.get('/api/admin/auth-status', (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const envPasscodeActive = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  const requiresSetup = isBootstrapRequired(tenantId);
  res.json({
    requiresSetup,
    envPasscodeActive,
    sessionTimeoutMinutes: SESSION_TIMEOUT_MINUTES,
  });
});

app.post('/api/admin/bootstrap', (req: Request, res: Response) => {
  const { tenantId, correlationId } = req as AuthenticatedRequest;
  if (Boolean((process.env.ADMIN_PASSCODE || '').trim())) {
    res.status(409).json({ error: 'Institutional passcode is already configured in environment settings.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Enter a valid institutional email address.' });
    return;
  }
  if (!fullName || fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Enter your full name (2 to 80 characters).' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  try {
    const tx = db.transaction((): { id: string; email: string; full_name: string; role: AdminRole } | null => {
      const countRow = db
        .prepare("SELECT COUNT(*) AS cnt FROM admin_users WHERE tenant_id = ? AND status = 'active'")
        .get(tenantId) as { cnt: number };
      if (countRow.cnt > 0) {
        return null;
      }
      const { hash, salt } = hashPassword(password);
      const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
      db.prepare(`
        INSERT INTO admin_users (id, tenant_id, email, full_name, role, password_hash, password_salt, status, created_at)
        VALUES (?, ?, ?, ?, 'super_admin', ?, ?, 'active', ?)
      `).run(userId, tenantId, email, fullName, hash, salt, new Date().toISOString());

      return { id: userId, email, full_name: fullName, role: 'super_admin' };
    });

    const createdUser = tx();
    if (!createdUser) {
      res.status(409).json({ error: 'An administrator account has already been configured. Please sign in.' });
      return;
    }

    const session = createSession(tenantId, createdUser);
    logAuditEvent({
      tenantId,
      actorId: createdUser.id,
      actorEmail: createdUser.email,
      actorRole: createdUser.role,
      action: 'admin.bootstrap',
      entityType: 'admin_user',
      entityId: createdUser.id,
      afterSummary: `Initial super_admin created (${createdUser.email})`,
      result: 'success',
      correlationId,
    });

    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      timeoutMinutes: SESSION_TIMEOUT_MINUTES,
      user: createdUser,
    });
  } catch {
    res.status(500).json({ error: 'Unable to complete initial setup. Please try again.' });
  }
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  const { tenantId, correlationId } = req as AuthenticatedRequest;
  const ip = getClientIp(req);

  if (!checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Wait 15 minutes before trying again.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || email.length > 160 || !password || password.length > 128) {
    res.status(400).json({ error: 'Institutional email and password are required.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, email, full_name, role, password_hash, password_salt, status FROM admin_users WHERE tenant_id = ? AND email = ?')
    .get(tenantId, email) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: AdminRole;
        password_hash: string;
        password_salt: string;
        status: string;
      }
    | undefined;

  // Check either institutional env passcode or stored user password hash
  const envPassOk = verifyEnvPasscode(password);
  let authenticatedUser: { id: string; email: string; full_name: string; role: AdminRole } | null = null;

  if (envPassOk) {
    authenticatedUser = userRow && userRow.status === 'active'
      ? { id: userRow.id, email: userRow.email, full_name: userRow.full_name, role: userRow.role }
      : { id: `env_${hashToken(email).slice(0, 10)}`, email, full_name: 'Campus Coordinator', role: 'super_admin' };
  } else if (userRow && userRow.status === 'active' && verifyPassword(password, userRow.password_hash, userRow.password_salt)) {
    authenticatedUser = { id: userRow.id, email: userRow.email, full_name: userRow.full_name, role: userRow.role };
  }

  if (!authenticatedUser) {
    logAuditEvent({
      tenantId,
      actorId: userRow?.id || 'anonymous',
      actorEmail: email,
      actorRole: userRow?.role || 'unknown',
      action: 'auth.login_failed',
      entityType: 'session',
      entityId: 'login',
      reason: 'Invalid credentials or suspended account',
      result: 'failure',
      correlationId,
    });
    res.status(401).json({ error: 'Invalid institutional email or password.' });
    return;
  }

  const session = createSession(tenantId, authenticatedUser);
  logAuditEvent({
    tenantId,
    actorId: authenticatedUser.id,
    actorEmail: authenticatedUser.email,
    actorRole: authenticatedUser.role,
    action: 'auth.login_success',
    entityType: 'session',
    entityId: 'login',
    result: 'success',
    correlationId,
  });

  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    timeoutMinutes: SESSION_TIMEOUT_MINUTES,
    user: authenticatedUser,
  });
});

app.post('/api/admin/logout', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { adminUser, tenantId, correlationId } = req as AuthenticatedRequest;
  if (adminUser) {
    db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(adminUser.sessionId);
    logAuditEvent({
      tenantId,
      actorId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: adminUser.role,
      action: 'auth.logout',
      entityType: 'session',
      entityId: adminUser.sessionId,
      result: 'success',
      correlationId,
    });
  }
  res.json({ ok: true });
});

app.get('/api/admin/me', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { adminUser } = req as AuthenticatedRequest;
  res.json({ user: adminUser, timeoutMinutes: SESSION_TIMEOUT_MINUTES });
});

// ========================
// ADMIN CONTENT & OPS ROUTES
// ========================

app.get('/api/admin/dashboard', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;

  const locations = db
    .prepare(`
      SELECT l.*, c.name AS category_name,
        EXISTS(SELECT 1 FROM routes r WHERE r.tenant_id = l.tenant_id AND r.location_id = l.id AND r.is_verified = 1) AS has_verified_route
      FROM locations l
      LEFT JOIN categories c ON c.tenant_id = l.tenant_id AND c.slug = l.category_slug
      WHERE l.tenant_id = ?
      ORDER BY l.updated_at DESC, l.name ASC
    `)
    .all(tenantId) as Array<Record<string, unknown>>;

  const reports = db
    .prepare(`
      SELECT * FROM issue_reports
      WHERE tenant_id = ?
      ORDER BY CASE status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END, created_at DESC
    `)
    .all(tenantId);

  const announcements = db
    .prepare('SELECT * FROM announcements WHERE tenant_id = ? ORDER BY created_at DESC')
    .all(tenantId);

  const latestAudit = db
    .prepare('SELECT created_at FROM audit_events WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(tenantId) as { created_at: string } | undefined;

  const funnelCounts = db
    .prepare(`
      SELECT event_name, COUNT(*) AS cnt
      FROM analytics_events
      WHERE tenant_id = ?
      GROUP BY event_name
    `)
    .all(tenantId) as Array<{ event_name: string; cnt: number }>;

  res.json({
    locations: locations.map(adminLocationView),
    reports,
    announcements,
    lastAuditAt: latestAudit?.created_at || null,
    funnelCounts,
  });
});

app.get('/api/admin/locations/:id', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const id = String(req.params.id || '').trim();
  const row = db
    .prepare('SELECT * FROM locations WHERE tenant_id = ? AND (id = ? OR code = ?)')
    .get(tenantId, id, id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Location record not found.' });
    return;
  }

  const routes = db
    .prepare('SELECT * FROM routes WHERE tenant_id = ? AND location_id = ?')
    .all(tenantId, row.id) as Array<Record<string, unknown>>;
  const pending = readPendingLocationChanges(row);
  const routeResponse = pending?.routes !== null && pending?.routes !== undefined
    ? pending.routes.map((route, index) => ({
      id: `draft_${row.id}_${index}`,
      location_id: row.id,
      start_point_code: route.start_point_code,
      estimated_minutes: route.estimated_minutes,
      distance_meters: route.distance_meters,
      steps: route.steps,
      is_verified: true,
      updated_at: row.updated_at,
    }))
    : routes.map((route) => ({
      ...route,
      steps: JSON.parse(String(route.steps_json || '[]')),
      is_verified: Boolean(route.is_verified),
    }));

  res.json({
    location: adminLocationView(row),
    routes: routeResponse,
  });
});

function validateLocationInput(body: Record<string, unknown>): { valid: true; data: Record<string, unknown> } | { valid: false; error: string } {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
  const categorySlug = typeof body.category_slug === 'string' ? body.category_slug.trim() : '';
  const building = typeof body.building === 'string' ? body.building.trim() : '';
  const floorRoom = typeof body.floor_room === 'string' ? body.floor_room.trim() || null : null;
  const shortSummary = typeof body.short_summary === 'string' ? body.short_summary.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() || null : null;
  const landmarkCues = typeof body.landmark_cues === 'string' ? body.landmark_cues.trim() || null : null;
  const openingHours = typeof body.opening_hours === 'string' ? body.opening_hours.trim() || null : null;
  const contactInfo = typeof body.contact_info === 'string' ? body.contact_info.trim() || null : null;
  const aliases = typeof body.aliases === 'string' ? body.aliases.trim() : '';
  const dataOwner = typeof body.data_owner === 'string' ? body.data_owner.trim() || 'Campus Coordinator' : 'Campus Coordinator';
  const accessibilityVerified = body.accessibility_verified === true;
  const accessibilityNote = typeof body.accessibility_note === 'string' ? body.accessibility_note.trim() || null : null;
  const restrictionReason = typeof body.restriction_reason === 'string' ? body.restriction_reason.trim() || null : null;
  const isFeatured = body.is_featured === true;
  const mapX = body.map_x === undefined ? 50 : body.map_x;
  const mapY = body.map_y === undefined ? 50 : body.map_y;

  if (!name || name.length > 140) return { valid: false, error: 'Destination name is required (max 140 characters).' };
  if (!code || !/^[A-Z0-9-]{2,20}$/.test(code)) return { valid: false, error: 'Room / location code must be 2–20 uppercase letters, digits, or hyphens.' };
  if (!['departments', 'labs', 'services', 'facilities'].includes(categorySlug)) return { valid: false, error: 'Select a valid category.' };
  if (!building || building.length > 100) return { valid: false, error: 'Building name is required.' };
  if (!shortSummary || shortSummary.length > 260) return { valid: false, error: 'Short summary is required (max 260 characters).' };
  if (body.accessibility_verified !== undefined && typeof body.accessibility_verified !== 'boolean') return { valid: false, error: 'Accessibility verification must be true or false.' };
  if (body.is_featured !== undefined && typeof body.is_featured !== 'boolean') return { valid: false, error: 'Featured must be true or false.' };
  if (typeof mapX !== 'number' || !Number.isFinite(mapX) || mapX < 0 || mapX > 100) return { valid: false, error: 'Map X must be a number from 0 to 100.' };
  if (typeof mapY !== 'number' || !Number.isFinite(mapY) || mapY < 0 || mapY > 100) return { valid: false, error: 'Map Y must be a number from 0 to 100.' };
  const lengthLimits: Array<[unknown, number, string]> = [
    [aliases, 500, 'Aliases'], [floorRoom, 100, 'Floor or room'], [description, 3000, 'Description'],
    [landmarkCues, 500, 'Landmark cues'], [openingHours, 120, 'Opening hours'], [contactInfo, 160, 'Contact info'],
    [dataOwner, 100, 'Data owner'], [accessibilityNote, 300, 'Accessibility note'], [restrictionReason, 300, 'Restriction reason'],
  ];
  for (const [value, maxLength, label] of lengthLimits) {
    if (typeof value === 'string' && value.length > maxLength) return { valid: false, error: `${label} must be ${maxLength} characters or fewer.` };
  }

  return {
    valid: true,
    data: {
      name,
      code,
      category_slug: categorySlug,
      building,
      floor_room: floorRoom,
      short_summary: shortSummary,
      description,
      landmark_cues: landmarkCues,
      opening_hours: openingHours,
      contact_info: contactInfo,
      aliases,
      data_owner: dataOwner,
      accessibility_verified: accessibilityVerified ? 1 : 0,
      accessibility_note: accessibilityNote,
      restriction_reason: restrictionReason,
      is_featured: isFeatured ? 1 : 0,
      map_x: mapX,
      map_y: mapY,
    },
  };
}

function validateRoutes(input: unknown, tenantId: string): { valid: true; routes: Array<{ start_point_code: string; estimated_minutes: number; distance_meters: number; steps: Array<{ instruction: string; landmark?: string }> }> } | { valid: false; error: string } {
  if (input === undefined) return { valid: true, routes: [] };
  if (!Array.isArray(input) || input.length > 20) return { valid: false, error: 'Routes must be a list of at most 20 entries.' };
  const exists = db.prepare('SELECT 1 FROM starting_points WHERE tenant_id = ? AND code = ?');
  const routes = [];
  const seen = new Set<string>();
  for (const candidate of input) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return { valid: false, error: 'Each route must be an object.' };
    const route = candidate as Record<string, unknown>;
    const code = typeof route.start_point_code === 'string' ? route.start_point_code.trim() : '';
    const minutes = route.estimated_minutes;
    const distance = route.distance_meters;
    if (!code || !exists.get(tenantId, code)) return { valid: false, error: 'Each route must use a valid campus starting point.' };
    if (seen.has(code)) return { valid: false, error: 'A destination can have only one route per starting point.' };
    if (!Number.isInteger(minutes) || Number(minutes) < 1 || Number(minutes) > 240) return { valid: false, error: 'Route time must be a whole number from 1 to 240 minutes.' };
    if (!Number.isInteger(distance) || Number(distance) < 1 || Number(distance) > 100000) return { valid: false, error: 'Route distance must be a whole number from 1 to 100000 meters.' };
    if (!Array.isArray(route.steps) || route.steps.length < 1 || route.steps.length > 20) return { valid: false, error: 'Each route needs 1 to 20 directions.' };
    const steps: Array<{ instruction: string; landmark?: string }> = [];
    for (const rawStep of route.steps) {
      if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) return { valid: false, error: 'Each route direction must be an object.' };
      const step = rawStep as Record<string, unknown>;
      const instruction = typeof step.instruction === 'string' ? step.instruction.trim() : '';
      const landmark = typeof step.landmark === 'string' ? step.landmark.trim() : '';
      if (!instruction || instruction.length > 300 || landmark.length > 160) return { valid: false, error: 'Route directions need an instruction (up to 300 characters) and landmark (up to 160 characters).' };
      steps.push(landmark ? { instruction, landmark } : { instruction });
    }
    seen.add(code);
    routes.push({ start_point_code: code, estimated_minutes: Number(minutes), distance_meters: Number(distance), steps });
  }
  return { valid: true, routes };
}

app.post('/api/admin/locations', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
  if (idempotencyKey.length > 128) {
    res.status(400).json({ error: 'Idempotency key must be 128 characters or fewer.' });
    return;
  }

  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT response_status, response_body FROM idempotency_keys WHERE key = ? AND tenant_id = ?')
      .get(idempotencyKey, tenantId) as { response_status: number; response_body: string } | undefined;
    if (existing) {
      res.status(existing.response_status).json(JSON.parse(existing.response_body));
      return;
    }
  }

  const parsed = validateLocationInput(req.body || {});
  if (!parsed.valid) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const parsedRoutes = validateRoutes(req.body?.routes, tenantId);
  if (!parsedRoutes.valid) {
    res.status(400).json({ error: parsedRoutes.error });
    return;
  }

  const requestedStatus = req.body?.status === 'published' || req.body?.status === 'temporarily_restricted' ? req.body.status : 'draft';
  if (requestedStatus !== 'draft' && adminUser!.role === 'content_editor') {
    res.status(403).json({ error: 'Content editors can save drafts only. A Campus Administrator must review and publish.' });
    return;
  }

  const d = parsed.data;
  const codeConflict = db
    .prepare('SELECT id FROM locations WHERE tenant_id = ? AND LOWER(code) = LOWER(?)')
    .get(tenantId, d.code);
  if (codeConflict) {
    res.status(409).json({ error: `A location with code "${d.code}" already exists.` });
    return;
  }

  const id = `loc_${crypto.randomUUID().slice(0, 10)}`;
  let slug = slugify(String(d.name)) || id;
  const slugConflict = db.prepare('SELECT id FROM locations WHERE tenant_id = ? AND slug = ?').get(tenantId, slug);
  if (slugConflict) {
    slug = `${slug}-${String(d.code).toLowerCase()}`;
  }

  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  db.transaction(() => {
    db.prepare(`
      INSERT INTO locations (
        id, tenant_id, slug, code, name, aliases, category_slug, building, floor_room,
        short_summary, description, landmark_cues, opening_hours, contact_info,
        accessibility_verified, accessibility_note, status, restriction_reason,
        data_owner, last_verified_at, is_featured, map_x, map_y, version, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id, tenantId, slug, d.code, d.name, d.aliases, d.category_slug, d.building, d.floor_room,
      d.short_summary, d.description, d.landmark_cues, d.opening_hours, d.contact_info,
      d.accessibility_verified, d.accessibility_note, requestedStatus, d.restriction_reason,
      d.data_owner, today, d.is_featured, d.map_x, d.map_y, now, adminUser!.email
    );

    if (req.body?.routes !== undefined) {
      const insertRoute = db.prepare(`
        INSERT INTO routes (id, tenant_id, location_id, start_point_code, estimated_minutes, distance_meters, steps_json, is_verified, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const rt of parsedRoutes.routes) {
          insertRoute.run(
            `rt_${crypto.randomUUID().slice(0, 10)}`,
            tenantId,
            id,
            rt.start_point_code,
            rt.estimated_minutes,
            rt.distance_meters,
            JSON.stringify(rt.steps),
            now
          );
      }
    }

    logAuditEvent({
      tenantId,
      actorId: adminUser!.id,
      actorEmail: adminUser!.email,
      actorRole: adminUser!.role,
      action: requestedStatus === 'draft' ? 'location.create_draft' : 'location.create_publish',
      entityType: 'location',
      entityId: id,
      entityCode: String(d.code),
      afterSummary: `${d.name} (${requestedStatus})`,
      result: 'success',
      correlationId,
    });
  })();

  const created = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  const payload = { ok: true, location: adminLocationView(created as Record<string, unknown>) };
  if (idempotencyKey) {
    db.prepare('INSERT OR IGNORE INTO idempotency_keys (key, tenant_id, response_status, response_body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(idempotencyKey, tenantId, 201, JSON.stringify(payload), now);
  }
  res.status(201).json(payload);
});

app.put('/api/admin/locations/:id', requireAdminAuth('content_editor'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const id = String(req.params.id || '').trim();
  const current = db.prepare('SELECT * FROM locations WHERE tenant_id = ? AND id = ?').get(tenantId, id) as
    | Record<string, unknown>
    | undefined;

  if (!current) {
    res.status(404).json({ error: 'Location record not found.' });
    return;
  }

  const currentDraft = readPendingLocationChanges(current);
  const currentEditVersion = Number(currentDraft ? current.draft_version ?? current.version : current.version);
  const expectedVersion = req.body?.expectedVersion;
  if (!Number.isInteger(expectedVersion) || Number(expectedVersion) < 1) {
    res.status(400).json({ error: 'A valid expectedVersion is required to update this location.' });
    return;
  }
  if (currentEditVersion !== expectedVersion) {
    res.status(409).json({
      error: 'This record was updated by another administrator while you were editing. Review the latest record before saving.',
      latestRecord: adminLocationView(current),
    });
    return;
  }

  const parsed = validateLocationInput(req.body || {});
  if (!parsed.valid) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const parsedRoutes = validateRoutes(req.body?.routes, tenantId);
  if (!parsedRoutes.valid) {
    res.status(400).json({ error: parsedRoutes.error });
    return;
  }

  const requestedStatus = typeof req.body?.status === 'string' ? req.body.status : String(current.status);
  if (!['published', 'draft', 'temporarily_restricted', 'inactive'].includes(requestedStatus)) {
    res.status(400).json({ error: 'Invalid location status.' });
    return;
  }
  if (requestedStatus !== 'draft' && adminUser!.role === 'content_editor') {
    res.status(403).json({ error: 'Content editors can only save drafts. A Campus Administrator must publish or change public status.' });
    return;
  }

  const d = parsed.data;
  const codeConflict = db
    .prepare('SELECT id FROM locations WHERE tenant_id = ? AND LOWER(code) = LOWER(?) AND id != ?')
    .get(tenantId, d.code, id);
  if (codeConflict) {
    res.status(409).json({ error: `Another location already uses code "${d.code}".` });
    return;
  }

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const nextVersion = currentEditVersion + 1;
  const isPublicRecord = current.status === 'published' || current.status === 'temporarily_restricted';
  const stageDraft = isPublicRecord && requestedStatus === 'draft';
  const routesToPublish = req.body?.routes !== undefined ? parsedRoutes.routes : currentDraft?.routes;

  db.transaction(() => {
    if (stageDraft) {
      const staged = JSON.stringify({
        data: d,
        routes: req.body?.routes !== undefined ? parsedRoutes.routes : currentDraft?.routes ?? null,
      });
      db.prepare(`
        UPDATE locations
        SET pending_changes_json = ?, draft_version = ?, draft_updated_at = ?, draft_updated_by = ?
        WHERE tenant_id = ? AND id = ?
      `).run(staged, nextVersion, now, adminUser!.email, tenantId, id);
    } else {
      db.prepare(`
        UPDATE locations SET
          code = ?, name = ?, aliases = ?, category_slug = ?, building = ?, floor_room = ?,
          short_summary = ?, description = ?, landmark_cues = ?, opening_hours = ?, contact_info = ?,
          accessibility_verified = ?, accessibility_note = ?, status = ?, restriction_reason = ?,
          data_owner = ?, last_verified_at = ?, is_featured = ?, map_x = ?, map_y = ?,
          pending_changes_json = NULL, draft_version = NULL, draft_updated_at = NULL, draft_updated_by = NULL,
          version = ?, updated_at = ?, updated_by = ?
        WHERE tenant_id = ? AND id = ?
      `).run(
        d.code, d.name, d.aliases, d.category_slug, d.building, d.floor_room,
        d.short_summary, d.description, d.landmark_cues, d.opening_hours, d.contact_info,
        d.accessibility_verified, d.accessibility_note, requestedStatus, d.restriction_reason,
        d.data_owner, today, d.is_featured, d.map_x, d.map_y,
        nextVersion, now, adminUser!.email, tenantId, id
      );
    }

    if (!stageDraft && routesToPublish !== null && routesToPublish !== undefined) {
      db.prepare('DELETE FROM routes WHERE tenant_id = ? AND location_id = ?').run(tenantId, id);
      const insertRoute = db.prepare(`
        INSERT INTO routes (id, tenant_id, location_id, start_point_code, estimated_minutes, distance_meters, steps_json, is_verified, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const rt of routesToPublish) {
          insertRoute.run(
            `rt_${crypto.randomUUID().slice(0, 10)}`,
            tenantId,
            id,
            rt.start_point_code,
            rt.estimated_minutes,
            rt.distance_meters,
            JSON.stringify(rt.steps),
            now
          );
      }
    }

    logAuditEvent({
      tenantId,
      actorId: adminUser!.id,
      actorEmail: adminUser!.email,
      actorRole: adminUser!.role,
      action: stageDraft ? 'location.save_draft' : requestedStatus === 'published' ? 'location.publish' : requestedStatus === 'inactive' ? 'location.deactivate' : 'location.update',
      entityType: 'location',
      entityId: id,
      entityCode: String(d.code),
      beforeSummary: `${currentDraft?.data.name || current.name} (${currentDraft ? 'draft' : current.status}, v${currentEditVersion})`,
      afterSummary: `${d.name} (${stageDraft ? 'draft' : requestedStatus}, v${nextVersion})`,
      reason: typeof req.body?.change_reason === 'string' ? req.body.change_reason.trim() : null,
      result: 'success',
      correlationId,
    });
  })();

  const updated = db.prepare('SELECT * FROM locations WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({
    ok: true,
    location: adminLocationView(updated),
  });
});

app.post('/api/admin/locations/:id/deactivate', requireAdminAuth('campus_admin'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const id = String(req.params.id || '').trim();
  const current = db.prepare('SELECT * FROM locations WHERE tenant_id = ? AND id = ?').get(tenantId, id) as
    | Record<string, unknown>
    | undefined;

  if (!current) {
    res.status(404).json({ error: 'Location record not found.' });
    return;
  }

  const now = new Date().toISOString();
  const nextVersion = Math.max(Number(current.version), Number(current.draft_version || current.version)) + 1;
  db.prepare(`UPDATE locations
    SET status = ?, pending_changes_json = NULL, draft_version = NULL, draft_updated_at = NULL, draft_updated_by = NULL,
        version = ?, updated_at = ?, updated_by = ?
    WHERE tenant_id = ? AND id = ?`)
    .run('inactive', nextVersion, now, adminUser!.email, tenantId, id);

  logAuditEvent({
    tenantId,
    actorId: adminUser!.id,
    actorEmail: adminUser!.email,
    actorRole: adminUser!.role,
    action: 'location.deactivate',
    entityType: 'location',
    entityId: id,
    entityCode: String(current.code),
    beforeSummary: `status: ${current.status}`,
    afterSummary: 'status: inactive',
    reason: typeof req.body?.reason === 'string' ? req.body.reason.trim() : 'Deactivated by administrator',
    result: 'success',
    correlationId,
  });

  res.json({ ok: true, status: 'inactive', version: nextVersion });
});

app.patch('/api/admin/reports/:id', requireAdminAuth('campus_admin'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const id = String(req.params.id || '').trim();
  const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  const internalNote = typeof req.body?.internal_note === 'string' ? req.body.internal_note.trim().slice(0, 500) : null;

  if (!['submitted', 'under_review', 'resolved', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Invalid report status.' });
    return;
  }

  const current = db.prepare('SELECT * FROM issue_reports WHERE tenant_id = ? AND id = ?').get(tenantId, id) as
    | Record<string, unknown>
    | undefined;
  if (!current) {
    res.status(404).json({ error: 'Issue report not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE issue_reports
    SET status = ?, internal_note = ?, reviewed_by = ?, updated_at = ?
    WHERE tenant_id = ? AND id = ?
  `).run(status, internalNote, adminUser!.email, now, tenantId, id);

  logAuditEvent({
    tenantId,
    actorId: adminUser!.id,
    actorEmail: adminUser!.email,
    actorRole: adminUser!.role,
    action: 'report.status_change',
    entityType: 'issue_report',
    entityId: id,
    entityCode: String(current.destination_name),
    beforeSummary: `status: ${current.status}`,
    afterSummary: `status: ${status}`,
    reason: internalNote,
    result: 'success',
    correlationId,
  });

  const updated = db.prepare('SELECT * FROM issue_reports WHERE id = ?').get(id);
  res.json({ ok: true, report: updated });
});

app.post('/api/admin/announcements', requireAdminAuth('campus_admin'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const severity = req.body?.severity === 'warning' ? 'warning' : 'info';
  const validFrom = typeof req.body?.valid_from === 'string' ? req.body.valid_from.trim() : new Date().toISOString().slice(0, 10);
  const validUntil = typeof req.body?.valid_until === 'string' ? req.body.valid_until.trim() : '';
  const status = req.body?.status === 'published' ? 'published' : 'draft';

  if (!title || title.length > 120) {
    res.status(400).json({ error: 'Announcement title is required (max 120 characters).' });
    return;
  }
  if (!message || message.length > 350) {
    res.status(400).json({ error: 'Announcement message is required (max 350 characters).' });
    return;
  }
  if (!isValidDate(validFrom) || !isValidDate(validUntil) || validUntil < validFrom) {
    res.status(400).json({ error: 'Provide a valid expiry date (YYYY-MM-DD).' });
    return;
  }

  const id = `ann_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO announcements (id, tenant_id, title, message, severity, valid_from, valid_until, status, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, tenantId, title, message, severity, validFrom, validUntil, status, adminUser!.email, now);

  logAuditEvent({
    tenantId,
    actorId: adminUser!.id,
    actorEmail: adminUser!.email,
    actorRole: adminUser!.role,
    action: status === 'published' ? 'announcement.publish' : 'announcement.create_draft',
    entityType: 'announcement',
    entityId: id,
    afterSummary: `${title} (until ${validUntil})`,
    result: 'success',
    correlationId,
  });

  const created = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
  res.status(201).json({ ok: true, announcement: created });
});

app.patch('/api/admin/announcements/:id/expire', requireAdminAuth('campus_admin'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const id = String(req.params.id || '').trim();
  const current = db.prepare('SELECT * FROM announcements WHERE tenant_id = ? AND id = ?').get(tenantId, id) as
    | Record<string, unknown>
    | undefined;
  if (!current) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }

  db.prepare("UPDATE announcements SET status = 'expired' WHERE tenant_id = ? AND id = ?").run(tenantId, id);
  logAuditEvent({
    tenantId,
    actorId: adminUser!.id,
    actorEmail: adminUser!.email,
    actorRole: adminUser!.role,
    action: 'announcement.expire',
    entityType: 'announcement',
    entityId: id,
    beforeSummary: `status: ${current.status}`,
    afterSummary: 'status: expired',
    result: 'success',
    correlationId,
  });

  res.json({ ok: true });
});

app.get('/api/admin/audit', requireAdminAuth('campus_admin'), (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const rows = db
    .prepare('SELECT * FROM audit_events WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200')
    .all(tenantId) as Array<Record<string, unknown>>;

  const filtered = rows.filter((row) => {
    if (actionFilter && actionFilter !== 'all' && !String(row.action).startsWith(actionFilter)) return false;
    if (!query) return true;
    return [row.actor_email, row.action, row.entity_code || '', row.after_summary || '', row.reason || '']
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  res.json({ items: filtered });
});

app.get('/api/admin/users', requireAdminAuth('super_admin'), (req: Request, res: Response) => {
  const { tenantId } = req as AuthenticatedRequest;
  const users = db
    .prepare('SELECT id, email, full_name, role, status, created_at FROM admin_users WHERE tenant_id = ? ORDER BY created_at DESC')
    .all(tenantId);
  res.json({ users });
});

app.post('/api/admin/users', requireAdminAuth('super_admin'), (req: Request, res: Response) => {
  const { tenantId, adminUser, correlationId } = req as AuthenticatedRequest;
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
  const role = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Enter a valid institutional email address.' });
    return;
  }
  if (!fullName || fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }
  if (!['content_editor', 'campus_admin', 'super_admin'].includes(role)) {
    res.status(400).json({ error: 'Select a valid role.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM admin_users WHERE tenant_id = ? AND email = ?').get(tenantId, email);
  if (exists) {
    res.status(409).json({ error: 'An admin account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO admin_users (id, tenant_id, email, full_name, role, password_hash, password_salt, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `).run(id, tenantId, email, fullName, role, hash, salt, now);

  logAuditEvent({
    tenantId,
    actorId: adminUser!.id,
    actorEmail: adminUser!.email,
    actorRole: adminUser!.role,
    action: 'admin.user_created',
    entityType: 'admin_user',
    entityId: id,
    afterSummary: `${email} (${role})`,
    result: 'success',
    correlationId,
  });

  res.status(201).json({
    ok: true,
    user: { id, email, full_name: fullName, role, status: 'active', created_at: now },
  });
});

// ========================
// VITE / STATIC SERVING
// ========================

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  const err = error as { status?: number; statusCode?: number; type?: string; message?: string };
  const status = err.status || err.statusCode || (err.type === 'entity.too.large' ? 413 : 500);
  const correlationId = (req as AuthenticatedRequest).correlationId || 'unavailable';
  if (status >= 500) {
    console.error(JSON.stringify({ level: 'error', correlationId, message: err.message || 'Unhandled server error' }));
  }
  if (res.headersSent) return;
  const clientError = status >= 400 && status < 500;
  res.status(status).json({
    error: clientError
      ? status === 413 ? 'Request body is too large.' : 'Request could not be processed.'
      : 'An unexpected server error occurred.',
    code: status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 400 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR',
    correlationId,
  });
};

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Campus Connect server running on http://localhost:${PORT}`);
  });
}

startServer().catch((error: unknown) => {
  console.error(JSON.stringify({ level: 'fatal', message: error instanceof Error ? error.message : 'Server startup failed' }));
  process.exitCode = 1;
});
