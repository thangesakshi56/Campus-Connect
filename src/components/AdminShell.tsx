import React, { useState } from 'react';
import { Menu, Shield, X } from 'lucide-react';
import { Link, useAuth, useRouter } from '../lib/router';

interface AdminShellProps {
  children: React.ReactNode;
  activeNav: 'dashboard' | 'editor' | 'audit';
}

export function AdminShell({ children, activeNav }: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { signOut } = useAuth();
  const { navigate } = useRouter();

  const navLinkClass = (isActive: boolean) =>
    `text-[13px] font-medium whitespace-nowrap shrink-0 py-5 border-b-2 transition-colors duration-150 ${
      isActive
        ? 'text-light-primary border-light-primary'
        : 'text-light-on-surface-variant border-transparent hover:text-light-primary'
    }`;

  async function handleSignOut() {
    await signOut();
    navigate('/admin/login');
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <header className="bg-light-surface-container-lowest border-b border-light-outline-variant sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/admin" className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Shield className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-headline text-[20px] leading-7 font-semibold text-light-on-surface whitespace-nowrap shrink-0">
              Campus Connect Admin
            </span>
          </Link>

          <nav aria-label="Admin navigation" className="hidden md:flex items-center gap-6">
            <Link to="/admin" className={navLinkClass(activeNav === 'dashboard')}>
              Dashboard
            </Link>
            <Link to="/admin/locations/new" className={navLinkClass(activeNav === 'editor')}>
              Location editor
            </Link>
            <Link to="/admin/audit" className={navLinkClass(activeNav === 'audit')}>
              Audit history
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/"
              className="hidden sm:inline-flex px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface text-[12px] font-medium hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
            >
              Public site
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface-variant text-[12px] font-medium hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
            >
              Sign out
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? 'Close admin menu' : 'Open admin menu'}
              onClick={() => setMobileOpen((p) => !p)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded border border-light-outline-variant"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="md:hidden border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 flex flex-col gap-1">
            <Link to="/admin" onClick={() => setMobileOpen(false)} className="py-2 px-3 rounded text-[14px] font-medium">
              Dashboard
            </Link>
            <Link
              to="/admin/locations/new"
              onClick={() => setMobileOpen(false)}
              className="py-2 px-3 rounded text-[14px] font-medium"
            >
              Location editor
            </Link>
            <Link
              to="/admin/audit"
              onClick={() => setMobileOpen(false)}
              className="py-2 px-3 rounded text-[14px] font-medium"
            >
              Audit history
            </Link>
            <Link to="/" onClick={() => setMobileOpen(false)} className="py-2 px-3 rounded text-[14px] text-light-primary">
              Public site
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-8 md:py-12 flex flex-col gap-8">
        {children}
      </main>
    </div>
  );
}
