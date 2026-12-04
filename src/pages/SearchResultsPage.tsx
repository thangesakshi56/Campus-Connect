import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Search, SearchX } from 'lucide-react';
import { PublicShell } from '../components/PublicShell';
import { fetchPublicLocations, trackEvent } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import type { LocationRecord } from '../types';

const CATEGORY_TABS = [
  { slug: 'all', label: 'All' },
  { slug: 'departments', label: 'Departments' },
  { slug: 'labs', label: 'Labs & Workshops' },
  { slug: 'services', label: 'Student Services' },
  { slug: 'facilities', label: 'Libraries & Halls' },
];

export function SearchResultsPage() {
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const initialQuery = params.get('q') || '';
  const initialCategory = params.get('category') || 'all';

  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [items, setItems] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [validationHint, setValidationHint] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(search);
    setQuery(sp.get('q') || '');
    setActiveCategory(sp.get('category') || 'all');
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    const t0 = performance.now();

    async function runSearch() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPublicLocations({ q: query.trim(), category: activeCategory });
        if (!cancelled) {
          setItems(res.items);
          trackEvent('search_results_shown', {
            result_count: res.total,
            latency_ms: Math.round(performance.now() - t0),
            query_category: activeCategory,
          });
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load campus directory results right now.');
          trackEvent('client_error_shown', {
            module: 'directory',
            error_category: 'search_failed',
            recoverable: true,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    const timer = setTimeout(runSearch, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, activeCategory]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed && query.length > 0) {
      setValidationHint('Enter a destination name, building, or room code to search.');
      return;
    }
    setValidationHint(null);
    trackEvent('search_submitted', { query_length: trimmed.length, category_filter: activeCategory });
    const nextParams = new URLSearchParams();
    if (trimmed) nextParams.set('q', trimmed);
    if (activeCategory !== 'all') nextParams.set('category', activeCategory);
    const qs = nextParams.toString();
    navigate(`/directory${qs ? `?${qs}` : ''}`);
  }

  function handleCategorySelect(slug: string) {
    setActiveCategory(slug);
    const nextParams = new URLSearchParams();
    if (query.trim()) nextParams.set('q', query.trim());
    if (slug !== 'all') nextParams.set('category', slug);
    const qs = nextParams.toString();
    navigate(`/directory${qs ? `?${qs}` : ''}`);
  }

  function resetFilters() {
    setQuery('');
    setActiveCategory('all');
    setValidationHint(null);
    navigate('/directory');
  }

  return (
    <PublicShell activeNav="directory">
      {/* Search & Filter Header */}
      <section className="border-b border-light-outline-variant bg-light-surface-container-lowest py-8">
        <div className="max-w-6xl mx-auto px-4 md:px-8 flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
              Campus directory
            </h1>
            <p className="text-[15px] text-light-on-surface-variant">
              Search active public buildings, offices, labs, and facilities by name or room code.
            </p>
          </div>

          <form
            onSubmit={handleFormSubmit}
            role="search"
            className="flex items-center w-full max-w-3xl rounded bg-light-surface-container-lowest border border-light-outline-variant p-1.5 transition-colors duration-150 focus-within:border-light-primary"
          >
            <Search className="w-5 h-5 text-light-on-surface-variant ml-3 mr-2 shrink-0" aria-hidden="true" />
            <input
              id="directory-search-input"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (validationHint) setValidationHint(null);
              }}
              aria-label="Filter campus directory"
              placeholder="Search by name, alias, building, or room code..."
              className="w-full border-0 bg-transparent text-light-on-surface placeholder:text-light-on-surface-variant text-[15px] focus:outline-none py-2.5 px-2"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium shrink-0 hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap"
            >
              Search
            </button>
          </form>

          {validationHint && (
            <p className="text-[13px] text-warning">{validationHint}</p>
          )}

          {/* Interactive Category Tabs */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by category">
            {CATEGORY_TABS.map((tab) => {
              const isSelected = activeCategory === tab.slug;
              return (
                <button
                  key={tab.slug}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleCategorySelect(tab.slug)}
                  className={`px-3.5 py-2 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    isSelected
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:border-light-primary'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Results List */}
      <section className="max-w-6xl w-full mx-auto px-4 md:px-8 py-10 md:py-12">
        <div className="flex items-center justify-between gap-4 mb-6">
          <p className="text-[13px] font-medium text-light-on-surface-variant tabular-nums">
            {loading
              ? 'Searching campus directory...'
              : `Showing ${items.length} verified destination${items.length === 1 ? '' : 's'}`}
          </p>
          <Link
            to={`/report-issue${query.trim() ? `?destination=${encodeURIComponent(query.trim())}` : ''}`}
            className="text-[13px] font-medium text-light-primary hover:underline whitespace-nowrap shrink-0"
          >
            Missing a place?
          </Link>
        </div>

        {error ? (
          <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center flex flex-col items-center gap-3">
            <p className="text-[15px] font-medium text-light-error">{error}</p>
            <button
              type="button"
              onClick={() => setQuery((q) => q)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-medium text-light-primary"
            >
              Retry search
            </button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-44 rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-10 text-center flex flex-col items-center gap-4">
            <span className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center">
              <SearchX className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1 max-w-md">
              <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
                No matching destination found
              </h2>
              <p className="text-[15px] text-light-on-surface-variant">
                {query.trim()
                  ? `No verified location matched "${query.trim()}". Try a shorter building name or room code, or report a missing location.`
                  : 'No locations found in this category.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="px-5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary text-[15px] font-medium hover:bg-light-surface-container-low"
              >
                Reset search
              </button>
              <Link
                to={`/report-issue${query.trim() ? `?destination=${encodeURIComponent(query.trim())}` : ''}`}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container"
              >
                Report missing place
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {items.map((loc, idx) => (
              <article
                key={loc.id}
                className="h-full rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <header className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-title text-[20px] leading-7 font-semibold text-light-on-surface">
                        <Link
                          to={`/destination/${loc.slug}`}
                          onClick={() =>
                            trackEvent('destination_selected', {
                              destination_id: loc.id,
                              result_position: idx + 1,
                              category: loc.category_slug,
                            })
                          }
                          className="hover:text-light-primary transition-colors duration-150"
                        >
                          {loc.name}
                        </Link>
                      </h2>
                      <p className="text-[13px] text-light-on-surface-variant">
                        {loc.building}
                        {loc.floor_room ? ` · ${loc.floor_room}` : ''}
                        {loc.category_name ? ` · ${loc.category_name}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[12px] px-2 py-1 rounded-sm shrink-0 ${
                        loc.status === 'temporarily_restricted'
                          ? 'text-warning bg-light-surface-container'
                          : 'text-light-primary bg-light-surface-variant'
                      }`}
                    >
                      {loc.code}
                    </span>
                  </header>
                  <p className="text-[15px] leading-[22px] text-light-on-surface-variant">
                    {loc.status === 'temporarily_restricted' && loc.restriction_reason
                      ? loc.restriction_reason
                      : loc.short_summary}
                  </p>
                </div>

                <footer className="pt-4 border-t border-light-outline-variant flex items-center justify-between gap-4">
                  {loc.status === 'temporarily_restricted' ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-warning">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      <span>Temporarily restricted</span>
                    </span>
                  ) : (
                    <Link
                      to={`/destination/${loc.slug}`}
                      onClick={() =>
                        trackEvent('destination_selected', {
                          destination_id: loc.id,
                          result_position: idx + 1,
                          category: loc.category_slug,
                        })
                      }
                      className="text-[13px] font-medium text-light-on-surface hover:text-light-primary"
                    >
                      View details
                    </Link>
                  )}

                  <Link
                    to={
                      loc.status === 'temporarily_restricted'
                        ? `/destination/${loc.slug}`
                        : `/directions/${loc.slug}`
                    }
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-light-primary hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>{loc.status === 'temporarily_restricted' ? 'View status' : 'Get directions'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </footer>
              </article>
            ))}
          </div>
        )}
      </section>
    </PublicShell>
  );
}
