import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, FileText, Map as MapIcon } from 'lucide-react';
import { CampusMapVisual } from '../components/CampusMapVisual';
import { PublicShell } from '../components/PublicShell';
import {
  fetchDestinationDetail,
  fetchPublicLocations,
  fetchPublicOverview,
  trackEvent,
} from '../lib/api';
import { Link, useRouter } from '../lib/router';
import type { LocationRecord, RouteRecord, StartingPoint } from '../types';

export function DirectionsPage({ slugOrId }: { slugOrId?: string }) {
  const { search, navigate } = useRouter();
  const queryParams = new URLSearchParams(search);
  const initialFallback = queryParams.get('fallback') === 'text';

  const [allLocations, setAllLocations] = useState<LocationRecord[]>([]);
  const [startingPoints, setStartingPoints] = useState<StartingPoint[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>(slugOrId || 'central-library');
  const [selectedStartCode, setSelectedStartCode] = useState<string>('GATE-01');
  const [destination, setDestination] = useState<LocationRecord | null>(null);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [textOnlyMode, setTextOnlyMode] = useState(initialFallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (slugOrId) {
      setSelectedSlug(slugOrId);
    }
  }, [slugOrId]);

  useEffect(() => {
    async function initMeta() {
      try {
        const [ov, locs] = await Promise.all([
          fetchPublicOverview(),
          fetchPublicLocations({}),
        ]);
        setStartingPoints(ov.startingPoints);
        setAllLocations(locs.items);
      } catch {
        // Fallback handled in route load
      }
    }
    void initMeta();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadRoute() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchDestinationDetail(selectedSlug);
        if (!cancelled) {
          setDestination(res.location);
          setRoutes(res.routes);
          trackEvent('directions_viewed', {
            destination_id: res.location.id,
            guidance_type: textOnlyMode ? 'text_fallback' : 'static_map_and_steps',
            map_loaded: !textOnlyMode,
          });
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load route guidance for this destination.');
          trackEvent('client_error_shown', {
            module: 'directions',
            error_category: 'route_fetch_failed',
            recoverable: true,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadRoute();
    return () => {
      cancelled = true;
    };
  }, [selectedSlug]);

  const activeStart =
    startingPoints.find((s) => s.code === selectedStartCode) ||
    startingPoints[0] || {
      code: 'GATE-01',
      name: 'Main Gate Security Post',
      landmark: 'West campus entrance',
      map_x: 10,
      map_y: 50,
    };

  const activeRoute = routes.find((r) => r.start_point_code === selectedStartCode) || null;
  const isRestricted = destination?.status === 'temporarily_restricted';

  return (
    <PublicShell activeNav="map">
      <div className="max-w-6xl w-full mx-auto px-4 md:px-8 py-8 md:py-12 flex flex-col gap-8">
        {/* Route Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-light-outline-variant pb-6">
          <div className="flex flex-col gap-1">
            {destination && (
              <Link
                to={`/destination/${destination.slug}`}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline mb-2"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to {destination.name}</span>
              </Link>
            )}
            <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
              Walking directions
            </h1>
            <p className="text-[15px] text-light-on-surface-variant">
              Static verified route guidance · No live GPS positioning required
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTextOnlyMode((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary text-[13px] font-medium hover:bg-light-surface-container-low shrink-0 whitespace-nowrap"
          >
            {textOnlyMode ? (
              <>
                <MapIcon className="w-4 h-4" aria-hidden="true" />
                <span>Show campus map</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>Switch to text-only fallback</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="rounded border border-light-outline-variant bg-light-surface-container-lowest p-6 flex items-center justify-between gap-4">
            <p className="text-[14px] text-light-error">{error}</p>
            <button
              type="button"
              onClick={() => setSelectedSlug((s) => s)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-medium text-light-primary"
            >
              Retry
            </button>
          </div>
        )}

        {/* 2-Column Route Controls & Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Starting Point & Destination Selectors + Steps */}
          <div className={`${textOnlyMode ? 'lg:col-span-12' : 'lg:col-span-6'} flex flex-col gap-6`}>
            <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
              {allLocations.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="destination-select" className="text-[13px] font-medium text-light-on-surface">
                    Destination
                  </label>
                  <select
                    id="destination-select"
                    value={selectedSlug}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedSlug(next);
                      navigate(`/directions/${next}`);
                    }}
                    className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                  >
                    {allLocations.map((loc) => (
                      <option key={loc.id} value={loc.slug}>
                        {loc.name} ({loc.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="start-point-select" className="text-[13px] font-medium text-light-on-surface">
                  Starting point
                </label>
                <select
                  id="start-point-select"
                  value={selectedStartCode}
                  onChange={(e) => {
                    setSelectedStartCode(e.target.value);
                    if (destination) {
                      trackEvent('directions_requested', {
                        destination_id: destination.id,
                        start_point_type: e.target.value,
                        route_available: routes.some((r) => r.start_point_code === e.target.value),
                      });
                    }
                  }}
                  className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                >
                  {(startingPoints.length > 0
                    ? startingPoints
                    : [
                        { code: 'GATE-01', name: 'Main Gate Security Post' },
                        { code: 'PLAZA-01', name: 'Central Courtyard Flagpole' },
                        { code: 'GATE-02', name: 'North Hostel Walkway' },
                      ]
                  ).map((sp) => (
                    <option key={sp.code} value={sp.code}>
                      {sp.name} ({sp.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-light-outline-variant gap-4">
                <div>
                  <span className="text-[12px] font-medium text-light-on-surface-variant block">
                    Selected destination
                  </span>
                  <span className="font-title text-[16px] font-semibold text-light-on-surface">
                    {destination ? `${destination.name} (${destination.code})` : 'Loading...'}
                  </span>
                </div>
                {activeRoute && !isRestricted && (
                  <span className="font-mono text-[12px] text-light-primary bg-light-surface-variant px-2.5 py-1 rounded-sm tabular-nums shrink-0">
                    ~{activeRoute.estimated_minutes} min walk · {activeRoute.distance_meters}m
                  </span>
                )}
              </div>
            </div>

            {/* Step-by-Step Guidance */}
            <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
              <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
                Verified route steps
              </h2>

              {loading ? (
                <div className="h-44 bg-light-surface-container-low rounded animate-pulse" />
              ) : isRestricted ? (
                <div className="rounded bg-light-surface-container-low border border-light-outline-variant p-5 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-1">
                    <p className="text-[14px] font-medium text-warning">Route suspended — destination restricted</p>
                    <p className="text-[14px] text-light-on-surface-variant">
                      {destination?.restriction_reason ||
                        'This destination is temporarily restricted. Route guidance is paused until normal access resumes.'}
                    </p>
                  </div>
                </div>
              ) : !activeRoute ? (
                <div className="rounded bg-light-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-2">
                  <p className="text-[15px] font-medium text-light-on-surface">
                    Verified route guidance is not currently available from {activeStart.name}
                  </p>
                  <p className="text-[14px] text-light-on-surface-variant">
                    Destination location: {destination?.building}
                    {destination?.floor_room ? `, ${destination.floor_room}` : ''}.{' '}
                    {destination?.landmark_cues || 'Ask at the Main Gate Visitor Information Kiosk for assistance.'}
                  </p>
                </div>
              ) : (
                <ol className="divide-y divide-light-outline-variant">
                  {activeRoute.steps.map((step, idx) => {
                    const isLast = idx === activeRoute.steps.length - 1;
                    return (
                      <li key={idx} className="py-4 flex items-start gap-4">
                        <span
                          className={`w-7 h-7 rounded-full font-mono text-[12px] flex items-center justify-center shrink-0 tabular-nums ${
                            isLast
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-variant text-light-primary'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="flex flex-col gap-1">
                          <p className="text-[15px] leading-[22px] text-light-on-surface">
                            {step.instruction}
                          </p>
                          {step.landmark && (
                            <span
                              className={`text-[13px] ${
                                isLast && destination?.accessibility_verified
                                  ? 'text-success font-medium'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {step.landmark}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>

          {/* Right: Static Map Card */}
          {!textOnlyMode && (
            <div className="lg:col-span-6 rounded bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col">
              <div className="p-4 border-b border-light-outline-variant flex items-center justify-between gap-4 bg-light-surface-container-low">
                <span className="text-[13px] font-medium text-light-on-surface">
                  Campus route diagram
                </span>
                <span className="font-mono text-[12px] text-light-on-surface-variant">STATIC MAP</span>
              </div>

              <CampusMapVisual
                heightClass="h-80"
                startPoint={activeStart}
                destination={destination}
                alt={`Static campus map showing walking path from ${activeStart.name} to ${destination?.name || 'destination'}`}
              />

              <div className="p-5 flex items-center justify-between gap-4">
                <span className="text-[13px] text-light-on-surface-variant">
                  If map tiles are slow on campus Wi-Fi, use the text-only fallback above.
                </span>
                <Link
                  to={`/report-issue?destination=${encodeURIComponent(
                    destination ? `${destination.name} (${destination.code})` : ''
                  )}`}
                  className="text-[12px] font-medium text-light-primary hover:underline shrink-0 whitespace-nowrap"
                >
                  Report blocked path
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
