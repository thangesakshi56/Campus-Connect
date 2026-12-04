import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Flag,
  FlaskConical,
  Headset,
  Library,
  Map as MapIcon,
  Search,
} from 'lucide-react';
import { CampusMapVisual } from '../components/CampusMapVisual';
import { PublicShell } from '../components/PublicShell';
import {
  fetchPublicLocations,
  fetchPublicOverview,
  trackEvent,
  type PublicOverviewResponse,
} from '../lib/api';
import { Link, useRouter } from '../lib/router';
import type { LocationRecord } from '../types';

function CategoryIcon({ slug }: { slug: string }) {
  switch (slug) {
    case 'departments':
      return <Building2 className="w-5 h-5" aria-hidden="true" />;
    case 'labs':
      return <FlaskConical className="w-5 h-5" aria-hidden="true" />;
    case 'services':
      return <Headset className="w-5 h-5" aria-hidden="true" />;
    default:
      return <Library className="w-5 h-5" aria-hidden="true" />;
  }
}

const QUICK_FINDS = [
  { label: 'Central Library', query: 'Central Library' },
  { label: 'Admissions Counter', query: 'Admissions' },
  { label: 'CS & Engineering', query: 'Computer Science' },
  { label: 'Health Center', query: 'Health Center' },
];

export function HomePage() {
  const { navigate } = useRouter();
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [featured, setFeatured] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
  const [filteredPreview, setFilteredPreview] = useState<LocationRecord[] | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, locs] = await Promise.all([
        fetchPublicOverview(),
        fetchPublicLocations({ featured: true }),
      ]);
      setOverview(ov);
      setFeatured(locs.items);
    } catch {
      setError('Unable to load the campus directory right now. You can still browse or report an issue.');
      trackEvent('client_error_shown', { module: 'home', error_category: 'fetch_overview', recoverable: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    trackEvent('landing_viewed', {
      device_class: window.innerWidth < 768 ? 'mobile' : 'desktop',
    });
    void loadData();
  }, []);

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchFeedback('Enter a building, department, or room code to search.');
      setFilteredPreview(null);
      return;
    }
    trackEvent('search_submitted', { query_length: trimmed.length, source: 'home_hero' });
    navigate(`/directory?q=${encodeURIComponent(trimmed)}`);
  }

  async function handleQuickChip(chipQuery: string) {
    setQuery(chipQuery);
    trackEvent('search_submitted', { query_length: chipQuery.length, source: 'quick_chip' });
    try {
      const res = await fetchPublicLocations({ q: chipQuery });
      setFilteredPreview(res.items);
      setSearchFeedback(
        res.items.length > 0
          ? `Showing ${res.items.length} verified destination${res.items.length === 1 ? '' : 's'} matching "${chipQuery}".`
          : `No verified destination matched "${chipQuery}". Try browsing categories or report a missing location.`
      );
    } catch {
      navigate(`/directory?q=${encodeURIComponent(chipQuery)}`);
    }
  }

  function clearSearch() {
    setQuery('');
    setSearchFeedback(null);
    setFilteredPreview(null);
  }

  const displayedLocations = filteredPreview ?? featured;
  const totalCount = overview?.totalVerifiedDestinations ?? 11;

  return (
    <PublicShell activeNav="home">
      {/* Active Announcements Strip (FR-ANN-001) */}
      {overview && overview.announcements.length > 0 && (
        <div className="border-b border-light-outline-variant bg-light-surface-container-low">
          <div className="max-w-6xl mx-auto px-4 md:px-8 py-3 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-[13px] leading-5 text-light-on-surface">
              <span className="font-semibold">{overview.announcements[0].title}:</span>{' '}
              <span className="text-light-on-surface-variant">{overview.announcements[0].message}</span>
            </div>
          </div>
        </div>
      )}

      {/* Search-First Campus Hero */}
      <section
        id="search-section"
        className="border-b border-light-outline-variant bg-light-surface-container-lowest py-12 md:py-16"
      >
        <div className="max-w-4xl mx-auto px-4 md:px-8 text-center flex flex-col items-center gap-6">
          <p className="text-[12px] font-medium text-light-primary tracking-wide">
            {overview?.campusName || 'Main Campus'} · {totalCount} Verified Destinations
          </p>

          <div className="flex flex-col items-center gap-4">
            <h1 className="font-display text-[32px] leading-[38px] md:text-[48px] md:leading-[56px] font-semibold tracking-tight text-light-on-surface text-balance">
              Find any building, office, or lab on campus
            </h1>
            <p className="text-[16px] md:text-[18px] leading-7 text-light-on-surface-variant max-w-2xl">
              Search verified room numbers, opening hours, and step-by-step walking directions from any campus gate—no login required.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            role="search"
            className="flex items-center w-full max-w-2xl rounded bg-light-surface-container-lowest border border-light-outline-variant p-1.5 transition-colors duration-150 focus-within:border-light-primary"
          >
            <Search className="w-5 h-5 text-light-on-surface-variant ml-3 mr-2 shrink-0" aria-hidden="true" />
            <input
              id="home-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search campus destinations"
              placeholder="Search buildings, labs, departments, or room codes..."
              className="w-full border-0 bg-transparent text-light-on-surface placeholder:text-light-on-surface-variant text-[15px] focus:outline-none py-2.5 px-2"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium shrink-0 hover:bg-light-primary-container transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
            >
              Search
            </button>
          </form>

          {searchFeedback && (
            <div className="w-full max-w-2xl rounded bg-light-surface-container-low border border-light-outline-variant px-4 py-3 text-left flex items-center justify-between gap-4">
              <p className="text-[13px] text-light-on-surface">{searchFeedback}</p>
              <div className="flex items-center gap-4 shrink-0">
                {query.trim() && (
                  <Link
                    to={`/directory?q=${encodeURIComponent(query.trim())}`}
                    className="text-[12px] font-medium text-light-primary hover:underline whitespace-nowrap"
                  >
                    Open full results
                  </Link>
                )}
                <button
                  type="button"
                  onClick={clearSearch}
                  className="text-[12px] font-medium text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1" aria-label="Popular campus searches">
            <span className="text-[12px] font-medium text-light-on-surface-variant mr-1">Quick find:</span>
            {QUICK_FINDS.map((chip) => (
              <button
                key={chip.query}
                type="button"
                onClick={() => handleQuickChip(chip.query)}
                className="px-3.5 py-1.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-[13px] font-medium hover:border-light-primary hover:text-light-primary transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2-Column Popular Destinations & Campus Map Overview */}
      <section id="campus-map-section" className="max-w-6xl w-full mx-auto px-4 md:px-8 py-12 md:py-16">
        {error && (
          <div className="mb-8 rounded border border-light-outline-variant bg-light-surface-container-lowest p-4 flex items-center justify-between gap-4">
            <p className="text-[14px] text-light-error">{error}</p>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-medium text-light-primary hover:bg-light-surface-container-low shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Popular Destinations */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4 border-b border-light-outline-variant pb-4">
              <div>
                <h2 className="font-headline text-[24px] leading-8 font-semibold text-light-on-surface">
                  {filteredPreview ? 'Matching destinations' : 'Popular destinations'}
                </h2>
                <p className="text-[13px] text-light-on-surface-variant">
                  Frequently visited offices and student counters
                </p>
              </div>
              <Link
                to="/directory"
                className="text-[13px] font-medium text-light-primary hover:underline whitespace-nowrap shrink-0"
              >
                Browse all {totalCount}
              </Link>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-40 rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 animate-pulse"
                  />
                ))}
              </div>
            ) : displayedLocations.length === 0 ? (
              <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center flex flex-col items-center gap-3">
                <p className="text-[15px] font-medium text-light-on-surface">No matching destinations</p>
                <p className="text-[13px] text-light-on-surface-variant">
                  Try another search term or report a missing campus location.
                </p>
                <div className="flex items-center gap-3 mt-1">
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-medium text-light-primary"
                  >
                    Reset
                  </button>
                  <Link
                    to={`/report-issue?destination=${encodeURIComponent(query)}`}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-[13px] font-medium"
                  >
                    Report missing place
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {displayedLocations.map((loc) => (
                  <article
                    key={loc.id}
                    className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-2">
                      <header className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="font-title text-[20px] leading-7 font-semibold text-light-on-surface">
                            <Link
                              to={`/destination/${loc.slug}`}
                              onClick={() =>
                                trackEvent('destination_selected', {
                                  destination_id: loc.id,
                                  category: loc.category_slug,
                                })
                              }
                              className="hover:text-light-primary transition-colors duration-150"
                            >
                              {loc.name}
                            </Link>
                          </h3>
                          <p className="text-[13px] text-light-on-surface-variant">
                            {loc.building}
                            {loc.floor_room ? ` · ${loc.floor_room}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-[12px] text-light-primary bg-light-surface-variant px-2 py-1 rounded-sm shrink-0">
                          {loc.code}
                        </span>
                      </header>
                      <p className="text-[15px] leading-[22px] text-light-on-surface-variant">
                        {loc.short_summary}
                      </p>
                    </div>

                    <footer className="pt-4 border-t border-light-outline-variant flex items-center justify-between gap-4">
                      {loc.status === 'temporarily_restricted' ? (
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-warning">
                          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                          <span>Temporarily restricted</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-success">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {loc.accessibility_verified ? 'Step-free entry · Verified' : 'Verified route'}
                          </span>
                        </span>
                      )}

                      <Link
                        to={
                          loc.status === 'temporarily_restricted'
                            ? `/destination/${loc.slug}`
                            : `/directions/${loc.slug}`
                        }
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-light-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>{loc.status === 'temporarily_restricted' ? 'View status' : 'View route'}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </Link>
                    </footer>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Campus Map Preview & Starting Points */}
          <aside className="lg:col-span-5 flex flex-col gap-6">
            <div className="border-b border-light-outline-variant pb-4">
              <h2 className="font-headline text-[24px] leading-8 font-semibold text-light-on-surface">
                Campus map overview
              </h2>
              <p className="text-[13px] text-light-on-surface-variant">
                Static verified routes · Text fallback always available
              </p>
            </div>

            <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col">
              <div className="border-b border-light-outline-variant">
                <CampusMapVisual
                  heightClass="h-56"
                  alt="Architectural site plan of the main campus showing academic blocks, central courtyard, and walkways"
                />
              </div>

              <div className="p-6 flex flex-col gap-4">
                <div>
                  <h3 className="font-title text-[16px] leading-6 font-semibold text-light-on-surface mb-1">
                    Supported starting points
                  </h3>
                  <p className="text-[13px] text-light-on-surface-variant">
                    Pick a campus entry point to view landmark-by-landmark walking steps.
                  </p>
                </div>

                <ul className="divide-y divide-light-outline-variant border border-light-outline-variant rounded bg-light-surface">
                  {(overview?.startingPoints || [
                    { code: 'GATE-01', name: 'Main Gate Security Post' },
                    { code: 'PLAZA-01', name: 'Central Courtyard Flagpole' },
                    { code: 'GATE-02', name: 'North Hostel Walkway' },
                  ]).map((sp) => (
                    <li key={sp.code} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[13px] text-light-on-surface">{sp.name}</span>
                      <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                        {sp.code}
                      </span>
                    </li>
                  ))}
                </ul>

                <Link
                  to="/directions"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant text-[15px] font-medium hover:bg-light-surface-container-low transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
                >
                  <MapIcon className="w-[18px] h-[18px]" aria-hidden="true" />
                  <span>Open campus map</span>
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Browse by Category */}
      <section
        id="categories-section"
        className="border-t border-light-outline-variant bg-light-surface-container-low py-12 md:py-16"
      >
        <div className="max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[24px] leading-8 font-semibold text-light-on-surface">
              Browse by category
            </h2>
            <p className="text-[15px] text-light-on-surface-variant">
              Explore verified campus locations grouped by department and service type
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {(overview?.categories || []).map((cat) => (
              <Link
                key={cat.slug}
                to={`/directory?category=${encodeURIComponent(cat.slug)}`}
                className="h-full rounded bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4 transition-colors duration-150 hover:border-light-primary hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <div className="w-10 h-10 rounded bg-light-surface-variant text-light-primary flex items-center justify-center shrink-0">
                  <CategoryIcon slug={cat.slug} />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-title text-[16px] font-semibold text-light-on-surface">
                    {cat.name}
                  </h3>
                  <p className="text-[13px] text-light-on-surface-variant tabular-nums">
                    {cat.count} verified {cat.count === 1 ? 'location' : 'locations'} · {cat.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Help & Report Incorrect Info Strip */}
      <section className="border-t border-light-outline-variant bg-light-surface-container-lowest py-12">
        <div className="max-w-6xl mx-auto px-4 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
              Spot an outdated room number or closed walkway?
            </h2>
            <p className="text-[15px] text-light-on-surface-variant">
              Help keep the directory accurate. Reports are reviewed by the Campus Coordinator before publishing.
            </p>
          </div>
          <Link
            to="/report-issue"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium shrink-0 hover:bg-light-primary-container transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
          >
            <Flag className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Report an issue</span>
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
