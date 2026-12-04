import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthSession } from '../types';
import { logoutAdmin } from './api';

interface RouterContextValue {
  pathname: string;
  search: string;
  hash: string;
  navigate: (to: string) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
    hash: window.location.hash || '',
  }));

  useEffect(() => {
    const onPopState = () => {
      setLoc({
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
        hash: window.location.hash || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    const nextPath = url.pathname;
    const nextSearch = url.search;
    const nextHash = url.hash;

    window.history.pushState({}, '', `${nextPath}${nextSearch}${nextHash}`);
    setLoc({ pathname: nextPath, search: nextSearch, hash: nextHash });

    if (nextHash) {
      requestAnimationFrame(() => {
        const el = document.getElementById(nextHash.slice(1));
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  return (
    <RouterContext.Provider value={{ ...loc, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}

export function Link({
  to,
  children,
  className = '',
  onClick,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const { navigate } = useRouter();
  return (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        if (onClick) onClick(e);
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

// In-memory Admin Auth Context (never persisted to localStorage/sessionStorage per security guidelines)
interface AuthContextValue {
  session: AuthSession | null;
  sessionNotice: string | null;
  setAuthSession: (session: AuthSession | null) => void;
  expireSession: (message?: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const setAuthSession = useCallback((next: AuthSession | null) => {
    setSession(next);
    if (next) setSessionNotice(null);
  }, []);

  const expireSession = useCallback((message?: string) => {
    setSession(null);
    setSessionNotice(message || 'Your session expired. Please sign in again.');
  }, []);

  const signOut = useCallback(async () => {
    if (session?.token) {
      try {
        await logoutAdmin(session.token);
      } catch {
        // Ignore network errors during logout
      }
    }
    setSession(null);
    setSessionNotice(null);
  }, [session?.token]);

  return (
    <AuthContext.Provider value={{ session, sessionNotice, setAuthSession, expireSession, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
