import React, { useState } from 'react';
import { Compass, Menu, ShieldCheck, X } from 'lucide-react';
import { Link, useAuth, useRouter } from '../lib/router';

interface PublicShellProps {
  children: React.ReactNode;
  activeNav?: 'home' | 'directory' | 'map' | 'categories' | 'report';
}

export function PublicShell({ children, activeNav = 'home' }: PublicShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { session } = useAuth();
  const { pathname } = useRouter();

  const resolvedNav =
    activeNav !== 'home'
      ? activeNav
      : pathname.startsWith('/directory') || pathname.startsWith('/destination')
        ? 'directory'
        : pathname.startsWith('/directions')
          ? 'map'
          : pathname.startsWith('/report-issue')
            ? 'report'
            : 'home';

  const navLinkClass = (isActive: boolean) =>
    `text-[13px] font-medium whitespace-nowrap shrink-0 py-5 border-b-2 transition-colors duration-150 ${
      isActive
        ? 'text-light-primary border-light-primary'
        : 'text-light-on-surface-variant border-transparent hover:text-light-primary'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <header className="bg-light-surface-container-lowest border-b border-light-outline-variant sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Compass className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-headline text-[20px] leading-7 font-semibold text-light-on-surface whitespace-nowrap shrink-0">
              Campus Connect
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            <Link to="/directory" className={navLinkClass(resolvedNav === 'directory')}>
              Directory
            </Link>
            <Link to="/directions" className={navLinkClass(resolvedNav === 'map')}>
              Campus map
            </Link>
            <Link to="/#categories-section" className={navLinkClass(resolvedNav === 'categories')}>
              Categories
            </Link>
            <Link to="/report-issue" className={navLinkClass(resolvedNav === 'report')}>
              Report an issue
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={session ? '/admin' : '/admin/login'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-[13px] font-medium hover:bg-light-surface-container-low transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>{session ? 'Admin portal' : 'Admin'}</span>
            </Link>

            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 flex flex-col gap-1"
          >
            <Link
              to="/directory"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded text-[14px] font-medium text-light-on-surface hover:bg-light-surface-container-low"
            >
              Directory
            </Link>
            <Link
              to="/directions"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded text-[14px] font-medium text-light-on-surface hover:bg-light-surface-container-low"
            >
              Campus map
            </Link>
            <Link
              to="/#categories-section"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded text-[14px] font-medium text-light-on-surface hover:bg-light-surface-container-low"
            >
              Categories
            </Link>
            <Link
              to="/report-issue"
              onClick={() => setMobileOpen(false)}
              className="py-2.5 px-3 rounded text-[14px] font-medium text-light-on-surface hover:bg-light-surface-container-low"
            >
              Report an issue
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1 flex flex-col">{children}</main>

      <footer className="border-t border-light-outline-variant bg-light-surface py-8">
        <div className="max-w-6xl mx-auto px-4 md:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-title text-[16px] font-semibold text-light-on-surface">
              Campus Connect
            </span>
            <span className="text-[13px] text-light-on-surface-variant">
              Verified campus directory · WCAG 2.2 AA accessible · Last audited 03 Dec 2026
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link
              to="/directions?fallback=text"
              className="text-[12px] font-medium text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Text-only fallback
            </Link>
            <Link
              to="/report-issue"
              className="text-[12px] font-medium text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Report missing place
            </Link>
            <Link
              to={session ? '/admin' : '/admin/login'}
              className="text-[12px] font-medium text-light-on-surface-variant hover:text-light-primary whitespace-nowrap"
            >
              Staff admin login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
