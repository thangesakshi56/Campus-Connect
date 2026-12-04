import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const projectRoot = process.cwd();
const testDataDir = mkdtempSync(path.join(os.tmpdir(), 'campus-connect-test-'));
let server;
let baseUrl;
let serverOutput = '';

async function unusedPort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Backend exited during startup:\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The server has not bound its port yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Backend did not start within 30 seconds:\n${serverOutput}`);
}

async function request(pathname, { method = 'GET', body, token, headers = {} } = {}) {
  if (headers.Host) {
    const requestHeaders = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
    if (body !== undefined) requestHeaders['content-type'] = 'application/json';
    if (token) requestHeaders.authorization = `Bearer ${token}`;
    return new Promise((resolve, reject) => {
      const outbound = http.request({
        hostname: '127.0.0.1',
        port: Number(new URL(baseUrl).port),
        path: pathname,
        method,
        headers: requestHeaders,
      }, (response) => {
        let responseText = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { responseText += chunk; });
        response.on('end', () => resolve({
          status: response.statusCode,
          json: async () => JSON.parse(responseText),
        }));
      });
      outbound.on('error', reject);
      if (body !== undefined) outbound.write(JSON.stringify(body));
      outbound.end();
    });
  }
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

before(async () => {
  const testDb = new Database(path.join(testDataDir, 'campus_connect.db'));
  testDb.exec(`CREATE TABLE tenants (
    id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, campus_name TEXT NOT NULL,
    primary_domain TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL
  )`);
  testDb.prepare(`INSERT INTO tenants (id, slug, name, campus_name, primary_domain, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?)`)
    .run('tenant_alt', 'alternate-campus', 'Alternate Campus', 'East Campus', 'alt.campus.test', new Date().toISOString());
  testDb.exec(`CREATE TABLE locations (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, slug TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
    aliases TEXT NOT NULL DEFAULT '', category_slug TEXT NOT NULL, building TEXT NOT NULL, floor_room TEXT,
    short_summary TEXT NOT NULL, description TEXT, landmark_cues TEXT, opening_hours TEXT, contact_info TEXT,
    accessibility_verified INTEGER NOT NULL DEFAULT 0, accessibility_note TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('published', 'draft', 'temporarily_restricted', 'inactive')),
    restriction_reason TEXT, data_owner TEXT NOT NULL, last_verified_at TEXT NOT NULL,
    is_featured INTEGER NOT NULL DEFAULT 0, map_x REAL NOT NULL DEFAULT 50, map_y REAL NOT NULL DEFAULT 50,
    version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    UNIQUE(tenant_id, slug), UNIQUE(tenant_id, code), FOREIGN KEY(tenant_id) REFERENCES tenants(id)
  )`);
  testDb.close();

  const port = await unusedPort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--experimental-strip-types', 'server.ts'], {
    cwd: projectRoot,
    env: { ...process.env, NODE_ENV: 'development', PORT: String(port), DATA_DIR: testDataDir, ADMIN_PASSCODE: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
  await waitForServer();
  const migratedDb = new Database(path.join(testDataDir, 'campus_connect.db'), { readonly: true });
  const migratedColumns = migratedDb.pragma('table_info(locations)').map((column) => column.name);
  migratedDb.close();
  for (const column of ['pending_changes_json', 'draft_version', 'draft_updated_at', 'draft_updated_by']) {
    assert.ok(migratedColumns.includes(column), `Expected schema migration to add ${column}`);
  }
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([once(server, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
  }
  rmSync(testDataDir, { recursive: true, force: true });
});

test('public API, validation, idempotency, authentication, and role checks', async () => {
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);

  const overview = await request('/api/public/overview');
  assert.equal(overview.status, 200);
  assert.ok((await overview.json()).totalVerifiedDestinations > 0);

  const locations = await request('/api/locations');
  assert.equal(locations.status, 200);
  assert.ok((await locations.json()).total > 0);
  assert.equal((await request('/api/locations?category=invalid')).status, 400);
  assert.equal((await request('/api/admin/dashboard')).status, 401);
  assert.equal((await request('/api/no-such-endpoint')).status, 404);

  const malformed = await fetch(`${baseUrl}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'INVALID_REQUEST');

  const reportBody = {
    issue_type: 'incorrect',
    destination_name: 'Test Library',
    details: 'Test-only report for the backend integration test',
    reporter_email: 'test@example.invalid',
  };
  const reportHeaders = { 'Idempotency-Key': 'integration-report-key' };
  const reportOne = await (await request('/api/reports', { method: 'POST', body: reportBody, headers: reportHeaders })).json();
  const reportTwo = await (await request('/api/reports', { method: 'POST', body: reportBody, headers: reportHeaders })).json();
  assert.equal(reportOne.id, reportTwo.id);

  const bootstrap = await request('/api/admin/bootstrap', {
    method: 'POST',
    body: { email: 'admin@example.invalid', full_name: 'Test Admin', password: 'Test-only-Password-92' },
  });
  assert.equal(bootstrap.status, 201);
  const admin = await bootstrap.json();
  assert.equal((await request('/api/admin/me', { token: admin.token })).status, 200);

  const altHost = { Host: 'alt.campus.test', 'X-Tenant-Id': 'tenant_main' };
  const alternateOverviewResponse = await request('/api/public/overview', { headers: altHost });
  assert.equal(alternateOverviewResponse.status, 200);
  const alternateOverview = await alternateOverviewResponse.json();
  assert.equal(alternateOverview.campusName, 'East Campus');
  assert.equal(alternateOverview.totalVerifiedDestinations, 0);
  const alternateBootstrap = await request('/api/admin/bootstrap', {
    method: 'POST',
    headers: { Host: 'alt.campus.test' },
    body: { email: 'admin@alternate.example.invalid', full_name: 'Alternate Admin', password: 'Alternate-test-82' },
  });
  assert.equal(alternateBootstrap.status, 201);
  const alternateAdmin = await alternateBootstrap.json();
  assert.equal((await request('/api/admin/me', { token: alternateAdmin.token })).status, 401);
  assert.equal((await request('/api/admin/me', { token: alternateAdmin.token, headers: altHost })).status, 200);

  const locationBody = {
    name: 'Integration Test Destination',
    code: 'TEST-999',
    category_slug: 'facilities',
    building: 'Test Building',
    short_summary: 'A temporary test destination',
    status: 'published',
  };
  const locationHeaders = { 'Idempotency-Key': 'integration-location-key' };
  const created = await (await request('/api/admin/locations', { method: 'POST', body: locationBody, token: admin.token, headers: locationHeaders })).json();
  const replayed = await (await request('/api/admin/locations', { method: 'POST', body: locationBody, token: admin.token, headers: locationHeaders })).json();
  assert.equal(created.location.id, replayed.location.id);
  const publicSearch = await request('/api/locations?q=TEST-999');
  const initialPublicResult = await publicSearch.json();
  assert.equal(initialPublicResult.total, 1);
  const initialPublicLocation = initialPublicResult.items[0];

  const missingVersion = await request(`/api/admin/locations/${created.location.id}`, {
    method: 'PUT',
    token: admin.token,
    body: { ...locationBody, status: 'draft', routes: [] },
  });
  assert.equal(missingVersion.status, 400);

  const draftResponse = await request(`/api/admin/locations/${created.location.id}`, {
    method: 'PUT',
    token: admin.token,
    body: { ...locationBody, name: 'Integration Test Destination Draft', status: 'draft', expectedVersion: 1, routes: [] },
  });
  assert.equal(draftResponse.status, 200);
  const draftResult = await draftResponse.json();
  assert.equal(draftResult.location.status, 'draft');
  assert.equal(draftResult.location.name, 'Integration Test Destination Draft');
  assert.equal(draftResult.location.version, 2);
  assert.equal('pending_changes_json' in draftResult.location, false);

  const adminDashboard = await request('/api/admin/dashboard', { token: admin.token });
  const dashboardDraft = (await adminDashboard.json()).locations.find((location) => location.id === created.location.id);
  assert.equal(dashboardDraft.status, 'draft');
  assert.equal(dashboardDraft.name, 'Integration Test Destination Draft');

  const activeSearch = await request('/api/locations?q=TEST-999');
  const activeLocation = (await activeSearch.json()).items[0];
  assert.equal(activeLocation.status, 'published');
  assert.equal(activeLocation.name, 'Integration Test Destination');
  assert.equal(activeLocation.version, initialPublicLocation.version);
  assert.equal(activeLocation.updated_at, initialPublicLocation.updated_at);
  assert.equal('pending_changes_json' in activeLocation, false);
  assert.equal('draft_version' in activeLocation, false);

  const staleUpdate = await request(`/api/admin/locations/${created.location.id}`, {
    method: 'PUT',
    token: admin.token,
    body: { expectedVersion: 1 },
  });
  assert.equal(staleUpdate.status, 409);
  assert.equal((await staleUpdate.json()).latestRecord.name, 'Integration Test Destination Draft');

  const publishDraft = await request(`/api/admin/locations/${created.location.id}`, {
    method: 'PUT',
    token: admin.token,
    body: { ...locationBody, name: 'Integration Test Destination Draft', expectedVersion: 2, routes: [] },
  });
  assert.equal(publishDraft.status, 200);
  assert.equal((await publishDraft.json()).location.version, 3);
  const publishedSearch = await request('/api/locations?q=TEST-999');
  const publishedLocation = (await publishedSearch.json()).items[0];
  assert.equal(publishedLocation.status, 'published');
  assert.equal(publishedLocation.name, 'Integration Test Destination Draft');

  const invalidRoute = await request('/api/admin/locations', {
    method: 'POST',
    token: admin.token,
    body: {
      ...locationBody,
      code: 'TEST-998',
      routes: [{ start_point_code: 'NOT-A-CAMPUS-POINT', estimated_minutes: 3, distance_meters: 100, steps: [{ instruction: 'Walk ahead' }] }],
    },
  });
  assert.equal(invalidRoute.status, 400);

  const badDates = await request('/api/admin/announcements', {
    method: 'POST',
    token: admin.token,
    body: { title: 'Test', message: 'Test', severity: 'info', valid_from: '2026-12-10', valid_until: '2026-12-01', status: 'draft' },
  });
  assert.equal(badDates.status, 400);

  const createdEditor = await request('/api/admin/users', {
    method: 'POST',
    token: admin.token,
    body: { email: 'editor@example.invalid', full_name: 'Test Editor', role: 'content_editor', password: 'Editor-test-92' },
  });
  assert.equal(createdEditor.status, 201);
  const editorLogin = await request('/api/admin/login', {
    method: 'POST',
    body: { email: 'editor@example.invalid', password: 'Editor-test-92' },
  });
  const editor = await editorLogin.json();
  assert.equal(editorLogin.status, 200);
  assert.equal((await request('/api/admin/users', { token: editor.token })).status, 403);

  assert.equal((await request('/api/admin/logout', { method: 'POST', token: admin.token })).status, 200);
  assert.equal((await request('/api/admin/me', { token: admin.token })).status, 401);
});
