import type {
  AdminUserRecord,
  AnnouncementRecord,
  AuditEventRecord,
  AuthSession,
  CategoryRecord,
  IssueReportRecord,
  IssueStatus,
  LocationRecord,
  RouteRecord,
  StartingPoint,
} from '../types';

const anonSessionId =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `pub_${crypto.randomUUID().slice(0, 12)}`
    : `pub_${Math.random().toString(36).slice(2, 12)}`;

export function trackEvent(eventName: string, properties: Record<string, unknown> = {}): void {
  try {
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_name: eventName,
        session_id: anonSessionId,
        properties,
      }),
      keepalive: true,
    });
  } catch {
    // Non-blocking analytics
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, { ...options, headers });
  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `Request failed (${response.status})`;
    throw new ApiError(msg, response.status, parsed);
  }

  return parsed as T;
}

export interface PublicOverviewResponse {
  campusName: string;
  totalVerifiedDestinations: number;
  categories: CategoryRecord[];
  startingPoints: StartingPoint[];
  announcements: AnnouncementRecord[];
}

export function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  return requestJson<PublicOverviewResponse>('/api/public/overview');
}

export function fetchPublicLocations(params: {
  q?: string;
  category?: string;
  featured?: boolean;
}): Promise<{ items: LocationRecord[]; total: number }> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.featured) sp.set('featured', 'true');
  const qs = sp.toString();
  return requestJson<{ items: LocationRecord[]; total: number }>(
    `/api/locations${qs ? `?${qs}` : ''}`
  );
}

export function fetchDestinationDetail(
  slugOrId: string
): Promise<{ location: LocationRecord; routes: RouteRecord[] }> {
  return requestJson<{ location: LocationRecord; routes: RouteRecord[] }>(
    `/api/locations/${encodeURIComponent(slugOrId)}`
  );
}

export function submitIssueReport(
  payload: {
    issue_type: string;
    destination_name: string;
    destination_id?: string | null;
    details: string;
    reporter_email?: string;
  },
  idempotencyKey: string
): Promise<{ ok: boolean; id: string; message: string }> {
  return requestJson('/api/reports', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload),
  });
}

// Admin APIs

export function fetchAuthStatus(): Promise<{
  requiresSetup: boolean;
  envPasscodeActive: boolean;
  sessionTimeoutMinutes: number;
}> {
  return requestJson('/api/admin/auth-status');
}

export function bootstrapAdmin(payload: {
  email: string;
  full_name: string;
  password: string;
}): Promise<AuthSession> {
  return requestJson('/api/admin/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAdmin(payload: { email: string; password: string }): Promise<AuthSession> {
  return requestJson('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutAdmin(token: string): Promise<{ ok: boolean }> {
  return requestJson('/api/admin/logout', { method: 'POST' }, token);
}

export interface AdminDashboardResponse {
  locations: LocationRecord[];
  reports: IssueReportRecord[];
  announcements: AnnouncementRecord[];
  lastAuditAt: string | null;
  funnelCounts: Array<{ event_name: string; cnt: number }>;
}

export function fetchAdminDashboard(token: string): Promise<AdminDashboardResponse> {
  return requestJson('/api/admin/dashboard', {}, token);
}

export function fetchAdminLocation(
  token: string,
  id: string
): Promise<{ location: LocationRecord; routes: RouteRecord[] }> {
  return requestJson(`/api/admin/locations/${encodeURIComponent(id)}`, {}, token);
}

export function createAdminLocation(
  token: string,
  payload: Record<string, unknown>,
  idempotencyKey: string
): Promise<{ ok: boolean; location: LocationRecord }> {
  return requestJson(
    '/api/admin/locations',
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateAdminLocation(
  token: string,
  id: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; location: LocationRecord }> {
  return requestJson(
    `/api/admin/locations/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function deactivateAdminLocation(
  token: string,
  id: string,
  reason: string
): Promise<{ ok: boolean; status: string; version: number }> {
  return requestJson(
    `/api/admin/locations/${encodeURIComponent(id)}/deactivate`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
    token
  );
}

export function updateReportStatus(
  token: string,
  id: string,
  payload: { status: IssueStatus; internal_note: string }
): Promise<{ ok: boolean; report: IssueReportRecord }> {
  return requestJson(
    `/api/admin/reports/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function createAdminAnnouncement(
  token: string,
  payload: {
    title: string;
    message: string;
    severity: 'info' | 'warning';
    valid_from: string;
    valid_until: string;
    status: 'draft' | 'published';
  }
): Promise<{ ok: boolean; announcement: AnnouncementRecord }> {
  return requestJson(
    '/api/admin/announcements',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function expireAdminAnnouncement(token: string, id: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/admin/announcements/${encodeURIComponent(id)}/expire`, { method: 'PATCH' }, token);
}

export function fetchAuditHistory(
  token: string,
  params: { action?: string; q?: string } = {}
): Promise<{ items: AuditEventRecord[] }> {
  const sp = new URLSearchParams();
  if (params.action) sp.set('action', params.action);
  if (params.q) sp.set('q', params.q);
  const qs = sp.toString();
  return requestJson(`/api/admin/audit${qs ? `?${qs}` : ''}`, {}, token);
}

export function fetchAdminUsers(token: string): Promise<{ users: AdminUserRecord[] }> {
  return requestJson('/api/admin/users', {}, token);
}

export function createAdminUser(
  token: string,
  payload: { email: string; full_name: string; role: string; password: string }
): Promise<{ ok: boolean; user: AdminUserRecord }> {
  return requestJson(
    '/api/admin/users',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}
