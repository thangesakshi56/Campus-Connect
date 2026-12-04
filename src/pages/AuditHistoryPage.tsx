import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { ApiError, fetchAuditHistory } from '../lib/api';
import { Link, useAuth, useRouter } from '../lib/router';
import type { AuditEventRecord } from '../types';

export function AuditHistoryPage() {
  const { session, expireSession } = useAuth();
  const { navigate } = useRouter();

  const [items, setItems] = useState<AuditEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!session) {
      navigate('/admin/login');
      return;
    }
    let cancelled = false;
    async function load() {
      if (!session) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAuditHistory(session.token, {
          action: actionFilter,
          q: query.trim(),
        });
        if (!cancelled) setItems(res.items);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          expireSession(err.message);
          navigate('/admin/login');
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load audit events.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    const t = setTimeout(load, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [session?.token, actionFilter, query]);

  if (!session) return null;

  const isRestrictedRole = session.user.role === 'content_editor';

  return (
    <AdminShell activeNav="audit">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline mb-2"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to dashboard</span>
            </Link>
            <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
              Audit history
            </h1>
            <p className="text-[15px] text-light-on-surface-variant">
              Immutable log of administrative sign-ins, location publications, deactivations, and report reviews.
            </p>
          </div>
        </div>

        {isRestrictedRole ? (
          <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center">
            <p className="text-[15px] font-medium text-light-on-surface">
              Audit history requires Campus Administrator or Super Administrator permissions.
            </p>
          </div>
        ) : (
          <section className="rounded bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
            <div className="px-6 py-4 border-b border-light-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All events' },
                  { id: 'location.', label: 'Locations' },
                  { id: 'auth.', label: 'Auth & sessions' },
                  { id: 'report.', label: 'Reports' },
                  { id: 'announcement.', label: 'Announcements' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActionFilter(f.id)}
                    className={`px-3 py-1.5 rounded-md text-[12px] font-medium ${
                      actionFilter === f.id
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface border border-light-outline-variant text-light-on-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center border border-light-outline-variant rounded bg-light-surface px-2.5 py-1.5">
                <Search className="w-4 h-4 text-light-on-surface-variant mr-2" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search actor or code..."
                  aria-label="Filter audit events"
                  className="bg-transparent border-0 text-[13px] focus:outline-none w-48"
                />
              </div>
            </div>

            {error ? (
              <div className="p-6 text-[14px] text-light-error">{error}</div>
            ) : loading ? (
              <div className="p-6 h-48 animate-pulse bg-light-surface-container-low" />
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-light-on-surface-variant">
                No audit events match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Timestamp (UTC)</th>
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Actor</th>
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Action</th>
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Target</th>
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Summary</th>
                      <th className="py-3 px-5 text-[12px] font-medium text-light-on-surface-variant">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {items.map((ev) => (
                      <tr key={ev.id} className="hover:bg-light-surface-container-low">
                        <td className="py-3.5 px-5 font-mono text-[12px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {ev.created_at.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="text-[13px] font-medium text-light-on-surface">{ev.actor_email}</div>
                          <div className="text-[11px] text-light-on-surface-variant">{ev.actor_role}</div>
                        </td>
                        <td className="py-3.5 px-5 font-mono text-[12px] text-light-primary whitespace-nowrap">
                          {ev.action}
                        </td>
                        <td className="py-3.5 px-5 font-mono text-[12px] text-light-on-surface whitespace-nowrap">
                          {ev.entity_code || ev.entity_id}
                        </td>
                        <td className="py-3.5 px-5 text-[13px] text-light-on-surface-variant">
                          {ev.after_summary || ev.reason || ev.before_summary || '—'}
                        </td>
                        <td className="py-3.5 px-5 text-[12px] font-medium whitespace-nowrap">
                          <span
                            className={
                              ev.result === 'success'
                                ? 'text-success'
                                : ev.result === 'denied'
                                  ? 'text-warning'
                                  : 'text-light-error'
                            }
                          >
                            {ev.result}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </AdminShell>
  );
}
