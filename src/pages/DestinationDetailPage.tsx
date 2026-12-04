import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Flag,
  Navigation,
  Share2,
} from 'lucide-react';
import { PublicShell } from '../components/PublicShell';
import { ApiError, fetchDestinationDetail, trackEvent } from '../lib/api';
import { Link } from '../lib/router';
import type { LocationRecord, RouteRecord } from '../types';

export function DestinationDetailPage({ slugOrId }: { slugOrId: string }) {
  const [location, setLocation] = useState<LocationRecord | null>(null);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailableMsg, setUnavailableMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setUnavailableMsg(null);
      try {
        const res = await fetchDestinationDetail(slugOrId);
        if (!cancelled) {
          setLocation(res.location);
          setRoutes(res.routes);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 410 || err.status === 404)) {
          setUnavailableMsg(err.message);
        } else {
          setError('Unable to load destination details right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slugOrId]);

  async function handleShareLink() {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  return (
    <PublicShell activeNav="directory">
      <div className="max-w-5xl w-full mx-auto px-4 md:px-8 py-8 md:py-12 flex flex-col gap-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px]">
          <Link to="/directory" className="inline-flex items-center gap-1 font-medium text-light-primary hover:underline">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to directory</span>
          </Link>
          <span className="text-light-on-surface-variant" aria-hidden="true">/</span>
          <span className="text-light-on-surface-variant truncate">
            {location?.name || slugOrId}
          </span>
        </nav>

        {loading ? (
          <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 h-64 animate-pulse" />
        ) : unavailableMsg ? (
          <section className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col gap-4">
            <div className="inline-flex items-center gap-2 text-warning font-medium text-[14px]">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              <span>Destination unavailable</span>
            </div>
            <h1 className="font-headline text-[28px] font-semibold text-light-on-surface">
              This location is not active in the public directory
            </h1>
            <p className="text-[15px] text-light-on-surface-variant max-w-2xl">
              {unavailableMsg}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/directory"
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container"
              >
                Browse active destinations
              </Link>
              <Link
                to="/report-issue"
                className="px-5 py-2.5 rounded border border-light-outline-variant text-light-primary text-[15px] font-medium hover:bg-light-surface-container-low"
              >
                Report an issue
              </Link>
            </div>
          </section>
        ) : error || !location ? (
          <section className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col gap-4">
            <p className="text-[15px] text-light-error">{error || 'Destination could not be loaded.'}</p>
            <Link to="/directory" className="text-[14px] font-medium text-light-primary hover:underline">
              Return to campus directory
            </Link>
          </section>
        ) : (
          <>
            {/* Restricted Status Notice (FR-INFO-003) */}
            {location.status === 'temporarily_restricted' && (
              <div
                role="status"
                className="rounded border border-light-outline-variant bg-light-surface-container-low p-5 flex items-start gap-3"
              >
                <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h2 className="font-title text-[16px] font-semibold text-warning">
                    Temporarily restricted access
                  </h2>
                  <p className="text-[14px] text-light-on-surface">
                    {location.restriction_reason ||
                      'Access to this destination is currently restricted. Check with the Campus Coordinator before visiting.'}
                  </p>
                </div>
              </div>
            )}

            {/* Destination Header Card */}
            <section className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 md:p-8 flex flex-col gap-6">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-[12px] text-light-primary bg-light-surface-variant px-2.5 py-1 rounded-sm">
                      {location.code}
                    </span>
                    {location.category_name && (
                      <span className="text-[12px] font-medium text-light-on-surface-variant">
                        {location.category_name}
                      </span>
                    )}
                    <span className="text-light-on-surface-variant" aria-hidden="true">·</span>
                    {location.status === 'temporarily_restricted' ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-warning">
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        <span>Restricted · Updated {location.last_verified_at}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Verified · Updated {location.last_verified_at}</span>
                      </span>
                    )}
                  </div>

                  <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
                    {location.name}
                  </h1>
                  <p className="text-[16px] md:text-[18px] leading-7 text-light-on-surface-variant max-w-2xl">
                    {location.description || location.short_summary}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
                  {location.status !== 'temporarily_restricted' && (
                    <Link
                      to={`/directions/${location.slug}`}
                      onClick={() =>
                        trackEvent('directions_requested', {
                          destination_id: location.id,
                          start_point_type: 'default',
                          route_available: routes.length > 0,
                        })
                      }
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap"
                    >
                      <Navigation className="w-[18px] h-[18px]" aria-hidden="true" />
                      <span>Get directions</span>
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={handleShareLink}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary text-[15px] font-medium hover:bg-light-surface-container-low transition-colors duration-150 whitespace-nowrap"
                  >
                    <Share2 className="w-[18px] h-[18px]" aria-hidden="true" />
                    <span>{copied ? 'Link copied' : 'Share link'}</span>
                  </button>
                </div>
              </div>

              {/* Verified Location Metadata Grid (FR-INFO-002: only approved, populated fields) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6 border-t border-light-outline-variant">
                <div className="rounded bg-light-surface-container-low p-4 flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-light-on-surface-variant">Building</span>
                  <span className="font-title text-[16px] font-semibold text-light-on-surface">
                    {location.building}
                  </span>
                </div>

                <div className="rounded bg-light-surface-container-low p-4 flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-light-on-surface-variant">Floor & Room</span>
                  <span className="font-title text-[16px] font-semibold text-light-on-surface">
                    {location.floor_room || 'Not specified'}
                  </span>
                </div>

                <div className="rounded bg-light-surface-container-low p-4 flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-light-on-surface-variant">Opening hours</span>
                  <span className="font-title text-[16px] font-semibold text-light-on-surface tabular-nums">
                    {location.opening_hours || 'Hours unavailable'}
                  </span>
                </div>

                <div className="rounded bg-light-surface-container-low p-4 flex flex-col gap-1">
                  <span className="text-[12px] font-medium text-light-on-surface-variant">Approved Contact</span>
                  <span className="font-title text-[16px] font-semibold text-light-on-surface tabular-nums">
                    {location.contact_info || 'Not published'}
                  </span>
                </div>
              </div>
            </section>

            {/* Landmark Cues & Accessibility Notes */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              <article className="h-full rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
                <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
                  Landmark & Entry Cues
                </h2>
                <p className="text-[15px] leading-[22px] text-light-on-surface-variant">
                  {location.landmark_cues || 'No specific exterior landmark cues recorded yet.'}
                </p>

                {location.accessibility_verified ? (
                  <div className="pt-2 flex items-start gap-2 text-light-primary">
                    <Accessibility className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="text-[13px] font-medium">
                      {location.accessibility_note || 'Step-free route verified by campus accessibility survey.'}
                    </span>
                  </div>
                ) : (
                  <div className="pt-2 flex items-start gap-2 text-light-on-surface-variant">
                    <Accessibility className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="text-[13px]">
                      Accessibility route survey not yet recorded for this entrance.
                    </span>
                  </div>
                )}
              </article>

              <article className="h-full rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
                    Report Incorrect Details
                  </h2>
                  <p className="text-[15px] leading-[22px] text-light-on-surface-variant">
                    If opening hours, room access, or contact details have changed, notify the Campus Coordinator for review.
                  </p>
                </div>
                <div>
                  <Link
                    to={`/report-issue?destination=${encodeURIComponent(`${location.name} (${location.code})`)}&destinationId=${encodeURIComponent(location.id)}`}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" />
                    <span>Report an issue with this destination</span>
                  </Link>
                </div>
              </article>
            </section>
          </>
        )}
      </div>
    </PublicShell>
  );
}
