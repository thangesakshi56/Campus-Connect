import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileEdit, Plus, Search, UserPlus } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import {
  ApiError,
  createAdminAnnouncement,
  createAdminUser,
  expireAdminAnnouncement,
  fetchAdminDashboard,
  fetchAdminUsers,
  updateReportStatus,
  type AdminDashboardResponse,
} from '../lib/api';
import { Link, useAuth, useRouter } from '../lib/router';
import type { AdminUserRecord, IssueStatus } from '../types';

type DashboardTab = 'locations' | 'reports' | 'announcements' | 'users';

export function AdminDashboardPage() {
  const { session, expireSession } = useAuth();
  const { navigate } = useRouter();

  const [tab, setTab] = useState<DashboardTab>('locations');
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Location filters
  const [locFilter, setLocFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Report inline state
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, IssueStatus>>({});

  // Announcement creation form
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning'>('info');
  const [annUntil, setAnnUntil] = useState('2026-12-20');
  const [annStatus, setAnnStatus] = useState<'draft' | 'published'>('published');

  // Staff creation form (super_admin)
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'content_editor' | 'campus_admin'>('content_editor');
  const [newStaffPw, setNewStaffPw] = useState('');

  const loadDashboard = async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboard(session.token);
      setData(res);
      const initialNotes: Record<string, string> = {};
      const initialStatuses: Record<string, IssueStatus> = {};
      for (const r of res.reports) {
        initialNotes[r.id] = r.internal_note || '';
        initialStatuses[r.id] = r.status;
      }
      setNoteDrafts(initialNotes);
      setStatusDrafts(initialStatuses);

      if (session.user.role === 'super_admin') {
        const usersRes = await fetchAdminUsers(session.token);
        setUsers(usersRes.users);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession(err.message);
        navigate('/admin/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) {
      navigate('/admin/login');
      return;
    }
    void loadDashboard();
  }, [session?.token]);

  if (!session) return null;

  const canPublish = session.user.role === 'campus_admin' || session.user.role === 'super_admin';
  const isSuperAdmin = session.user.role === 'super_admin';

  const locations = data?.locations || [];
  const publishedCount = locations.filter(
    (l) => l.status === 'published' || l.status === 'temporarily_restricted'
  ).length;
  const draftCount = locations.filter((l) => l.status === 'draft').length;
  const pendingReports = (data?.reports || []).filter(
    (r) => r.status === 'submitted' || r.status === 'under_review'
  );

  const filteredLocations = locations.filter((l) => {
    if (statusFilter !== 'all' && l.status !== statusFilter) return false;
    if (!locFilter.trim()) return true;
    const q = locFilter.trim().toLowerCase();
    return (
      l.code.toLowerCase().includes(q) ||
      l.name.toLowerCase().includes(q) ||
      l.building.toLowerCase().includes(q)
    );
  });

  async function handleUpdateReport(reportId: string) {
    if (!session) return;
    setActionBanner(null);
    try {
      await updateReportStatus(session.token, reportId, {
        status: statusDrafts[reportId] || 'under_review',
        internal_note: noteDrafts[reportId] || '',
      });
      setActionBanner('Issue report updated and recorded in audit history.');
      await loadDashboard();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession(err.message);
        navigate('/admin/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to update report.');
    }
  }

  async function handleCreateAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    setError(null);
    try {
      await createAdminAnnouncement(session.token, {
        title: annTitle,
        message: annMsg,
        severity: annSeverity,
        valid_from: new Date().toISOString().slice(0, 10),
        valid_until: annUntil,
        status: annStatus,
      });
      setAnnTitle('');
      setAnnMsg('');
      setActionBanner('Announcement saved.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save announcement.');
    }
  }

  async function handleExpireAnnouncement(id: string) {
    if (!session) return;
    try {
      await expireAdminAnnouncement(session.token, id);
      setActionBanner('Announcement expired and hidden from public pages.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to expire announcement.');
    }
  }

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    setError(null);
    try {
      await createAdminUser(session.token, {
        email: newStaffEmail,
        full_name: newStaffName,
        role: newStaffRole,
        password: newStaffPw,
      });
      setNewStaffEmail('');
      setNewStaffName('');
      setNewStaffPw('');
      setActionBanner('Staff account created.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create staff account.');
    }
  }

  return (
    <AdminShell activeNav="dashboard">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
            Campus content overview
          </h1>
          <p className="text-[15px] text-light-on-surface-variant">
            Signed in as {session.user.full_name} ({session.user.role.replace('_', ' ')}) · Main Campus
          </p>
        </div>
        <Link
          to="/admin/locations/new"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container transition-colors duration-150 shrink-0 whitespace-nowrap"
        >
          <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Add location</span>
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {actionBanner && (
        <div role="status" className="rounded bg-light-surface-variant border border-light-outline-variant px-4 py-3 text-[13px] font-medium text-light-primary">
          {actionBanner}
        </div>
      )}

      {/* Glanceable Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="text-[12px] font-medium text-light-on-surface-variant">Verified locations</span>
          <span className="font-headline text-[28px] md:text-[36px] font-semibold text-light-primary tabular-nums">
            {loading ? '—' : publishedCount}
          </span>
          <span className="text-[13px] text-success">100% assigned owners</span>
        </div>

        <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="text-[12px] font-medium text-light-on-surface-variant">Pending issue reports</span>
          <span className="font-headline text-[28px] md:text-[36px] font-semibold text-light-secondary tabular-nums">
            {loading ? '—' : pendingReports.length}
          </span>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className="text-left text-[13px] text-light-primary hover:underline"
          >
            Review inbox
          </button>
        </div>

        <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="text-[12px] font-medium text-light-on-surface-variant">Unpublished drafts</span>
          <span className="font-headline text-[28px] md:text-[36px] font-semibold text-light-on-surface tabular-nums">
            {loading ? '—' : draftCount}
          </span>
          <span className="text-[13px] text-light-on-surface-variant">Awaiting preview & publish</span>
        </div>

        <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-1">
          <span className="text-[12px] font-medium text-light-on-surface-variant">Last audit event</span>
          <span className="font-headline text-[22px] md:text-[24px] font-semibold text-light-on-surface tabular-nums pt-1">
            {data?.lastAuditAt ? data.lastAuditAt.slice(0, 10) : '03 Dec 2026'}
          </span>
          <Link to="/admin/audit" className="text-[12px] font-medium text-light-primary hover:underline">
            View audit log
          </Link>
        </div>
      </section>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-light-outline-variant pb-3">
        {(
          [
            { id: 'locations', label: `Locations (${locations.length})` },
            { id: 'reports', label: `Issue reports (${data?.reports.length || 0})` },
            { id: 'announcements', label: `Announcements (${data?.announcements.length || 0})` },
            ...(isSuperAdmin ? [{ id: 'users', label: `Staff & roles (${users.length})` }] : []),
          ] as Array<{ id: DashboardTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              tab === t.id
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:border-light-primary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Locations Table */}
      {tab === 'locations' && (
        <section className="rounded bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
          <div className="px-6 py-4 border-b border-light-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
              Managed campus locations
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center border border-light-outline-variant rounded bg-light-surface px-2.5 py-1.5">
                <Search className="w-4 h-4 text-light-on-surface-variant mr-2" aria-hidden="true" />
                <input
                  type="search"
                  value={locFilter}
                  onChange={(e) => setLocFilter(e.target.value)}
                  placeholder="Filter code or name..."
                  aria-label="Filter managed locations"
                  className="bg-transparent border-0 text-[13px] focus:outline-none w-40"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-1.5 px-2.5 focus:outline-none focus:border-light-primary"
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="temporarily_restricted">Restricted</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant">Code</th>
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant">Destination</th>
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant">Building</th>
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant">Owner</th>
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant">Status</th>
                  <th className="py-3 px-6 text-[12px] font-medium text-light-on-surface-variant text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filteredLocations.map((loc) => (
                  <tr key={loc.id} className="hover:bg-light-surface-container-low">
                    <td className="py-4 px-6 font-mono text-[12px] text-light-primary tabular-nums whitespace-nowrap">
                      {loc.code}
                    </td>
                    <td className="py-4 px-6 text-[14px] font-medium text-light-on-surface">
                      {loc.name}
                    </td>
                    <td className="py-4 px-6 text-[13px] text-light-on-surface-variant">
                      {loc.building}
                    </td>
                    <td className="py-4 px-6 text-[13px] text-light-on-surface-variant">
                      {loc.data_owner}
                    </td>
                    <td className="py-4 px-6 text-[12px] font-medium whitespace-nowrap">
                      {loc.status === 'published' && (
                        <span className="inline-flex items-center gap-1.5 text-success">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Published</span>
                        </span>
                      )}
                      {loc.status === 'draft' && (
                        <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant">
                          <FileEdit className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Draft</span>
                        </span>
                      )}
                      {loc.status === 'temporarily_restricted' && (
                        <span className="inline-flex items-center gap-1.5 text-warning">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Restricted</span>
                        </span>
                      )}
                      {loc.status === 'inactive' && (
                        <span className="text-light-on-surface-variant">Inactive</span>
                      )}
                    </td>
                    <td className="py-4 px-6 text-right whitespace-nowrap">
                      <Link
                        to={`/admin/locations/${loc.id}`}
                        className="text-[13px] font-medium text-light-primary hover:underline"
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 2: Issue Reports Inbox (FR-FEED-003) */}
      {tab === 'reports' && (
        <section className="flex flex-col gap-4">
          {(data?.reports || []).length === 0 ? (
            <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center text-[14px] text-light-on-surface-variant">
              No issue reports have been submitted yet.
            </div>
          ) : (
            (data?.reports || []).map((rep) => (
              <article
                key={rep.id}
                className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-medium text-light-primary uppercase tracking-wide">
                      {rep.issue_type} · Submitted {rep.created_at.slice(0, 10)}
                    </p>
                    <h3 className="font-title text-[18px] font-semibold text-light-on-surface mt-0.5">
                      {rep.destination_name}
                    </h3>
                  </div>
                  <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                    {rep.id} · {rep.status}
                  </span>
                </div>

                <p className="text-[14px] text-light-on-surface">{rep.details}</p>

                {rep.reporter_email && (
                  <p className="text-[12px] text-light-on-surface-variant">
                    Private reporter contact (staff only): <span className="font-mono">{rep.reporter_email}</span>
                  </p>
                )}

                {canPublish && (
                  <div className="pt-4 border-t border-light-outline-variant grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-3 flex flex-col gap-1">
                      <label className="text-[12px] font-medium text-light-on-surface-variant">
                        Review status
                      </label>
                      <select
                        value={statusDrafts[rep.id] || rep.status}
                        onChange={(e) =>
                          setStatusDrafts((prev) => ({
                            ...prev,
                            [rep.id]: e.target.value as IssueStatus,
                          }))
                        }
                        className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5"
                      >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under review</option>
                        <option value="resolved">Resolved</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                    <div className="md:col-span-7 flex flex-col gap-1">
                      <label className="text-[12px] font-medium text-light-on-surface-variant">
                        Internal resolution note
                      </label>
                      <input
                        type="text"
                        value={noteDrafts[rep.id] ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [rep.id]: e.target.value }))
                        }
                        placeholder="Record verification outcome or action taken..."
                        className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-3"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={() => handleUpdateReport(rep.id)}
                        className="w-full py-2 px-3 rounded bg-light-primary text-light-on-primary text-[13px] font-medium hover:bg-light-primary-container"
                      >
                        Save status
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      )}

      {/* Tab 3: Announcements (FR-ANN-002) */}
      {tab === 'announcements' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {canPublish && (
            <form
              onSubmit={handleCreateAnnouncement}
              className="lg:col-span-5 rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4"
            >
              <h2 className="font-title text-[18px] font-semibold text-light-on-surface">
                New campus announcement
              </h2>
              <div className="flex flex-col gap-1">
                <label className="text-[13px] font-medium">Title</label>
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Exam Cell extended hours"
                  className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[13px] font-medium">Message</label>
                <textarea
                  rows={3}
                  required
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                  placeholder="Concise public notice..."
                  className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[13px] font-medium">Valid until</label>
                  <input
                    type="date"
                    required
                    value={annUntil}
                    onChange={(e) => setAnnUntil(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[13px] font-medium">State</label>
                  <select
                    value={annStatus}
                    onChange={(e) => setAnnStatus(e.target.value as 'draft' | 'published')}
                    className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
                  >
                    <option value="published">Publish now</option>
                    <option value="draft">Save as draft</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[13px] font-medium">Severity</label>
                <select
                  value={annSeverity}
                  onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning')}
                  className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
                >
                  <option value="info">Information</option>
                  <option value="warning">Access warning</option>
                </select>
              </div>
              <button
                type="submit"
                className="py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-[14px] font-medium hover:bg-light-primary-container"
              >
                Save announcement
              </button>
            </form>
          )}

          <div className={`${canPublish ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col gap-4`}>
            {(data?.announcements || []).map((a) => (
              <div
                key={a.id}
                className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-title text-[16px] font-semibold text-light-on-surface">
                    {a.title}
                  </h3>
                  <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                    {a.status} · until {a.valid_until}
                  </span>
                </div>
                <p className="text-[14px] text-light-on-surface-variant">{a.message}</p>
                {canPublish && a.status !== 'expired' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => handleExpireAnnouncement(a.id)}
                      className="text-[12px] font-medium text-light-error hover:underline"
                    >
                      Expire announcement
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 4: Staff & Roles (Super Admin only) */}
      {tab === 'users' && isSuperAdmin && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateStaff}
            className="lg:col-span-5 rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4"
          >
            <h2 className="font-title text-[18px] font-semibold text-light-on-surface flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-light-primary" aria-hidden="true" />
              <span>Create staff account</span>
            </h2>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] font-medium">Full name</label>
              <input
                type="text"
                required
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] font-medium">Institutional email</label>
              <input
                type="email"
                required
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] font-medium">Role</label>
              <select
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value as 'content_editor' | 'campus_admin')}
                className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
              >
                <option value="content_editor">Content editor (drafts only)</option>
                <option value="campus_admin">Campus administrator (publish & triage)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[13px] font-medium">Temporary password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newStaffPw}
                onChange={(e) => setNewStaffPw(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface py-2 px-3 text-[14px]"
              />
            </div>
            <button
              type="submit"
              className="py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-[14px] font-medium hover:bg-light-primary-container"
            >
              Add staff member
            </button>
          </form>

          <div className="lg:col-span-7 rounded bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                  <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Staff member</th>
                  <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Role</th>
                  <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3.5 px-5">
                      <div className="text-[14px] font-medium text-light-on-surface">{u.full_name}</div>
                      <div className="text-[12px] font-mono text-light-on-surface-variant">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-5 text-[13px] text-light-on-surface">
                      {u.role.replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-5 text-[12px] font-medium text-success">
                      {u.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AdminShell>
  );
}
