import React, { useEffect, useState } from 'react';
import { ArrowLeft, Compass, Eye, EyeOff, Shield } from 'lucide-react';
import { ApiError, bootstrapAdmin, fetchAuthStatus, loginAdmin } from '../lib/api';
import { Link, useAuth, useRouter } from '../lib/router';

export function AdminLoginPage() {
  const { session, sessionNotice, setAuthSession } = useAuth();
  const { navigate } = useRouter();

  const [requiresSetup, setRequiresSetup] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [timeoutMinutes, setTimeoutMinutes] = useState(30);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) {
      navigate('/admin');
      return;
    }
    let cancelled = false;
    async function checkStatus() {
      setStatusLoading(true);
      try {
        const res = await fetchAuthStatus();
        if (!cancelled) {
          setRequiresSetup(res.requiresSetup);
          setTimeoutMinutes(res.sessionTimeoutMinutes);
        }
      } catch {
        // Default to standard sign-in form if status check fails
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    }
    void checkStatus();
    return () => {
      cancelled = true;
    };
  }, [session, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const authRes = requiresSetup
        ? await bootstrapAdmin({
            email: email.trim(),
            full_name: fullName.trim(),
            password,
          })
        : await loginAdmin({
            email: email.trim(),
            password,
          });

      setAuthSession(authRes);
      navigate('/admin');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to verify credentials. Check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-light-surface text-light-on-surface px-4 py-12">
      <div className="w-full max-w-md flex flex-col gap-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <span className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="font-headline text-[20px] font-semibold text-light-on-surface">
              Campus Connect
            </span>
          </Link>
          <h1 className="font-headline text-[24px] leading-8 font-semibold text-light-on-surface mt-2">
            {requiresSetup ? 'Initial admin account setup' : 'Staff admin sign in'}
          </h1>
          <p className="text-[13px] text-light-on-surface-variant">
            {requiresSetup
              ? 'Create the initial Campus Super Administrator account for this deployment.'
              : 'Authorized Campus Coordinators and Content Editors only.'}
          </p>
        </div>

        {/* Auth Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 md:p-8 flex flex-col gap-4"
        >
          {sessionNotice && !error && (
            <div
              role="status"
              className="rounded bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-[13px] text-warning"
            >
              {sessionNotice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded bg-light-error-container text-light-on-error-container px-3.5 py-2.5 text-[13px] font-medium"
            >
              {error}
            </div>
          )}

          {statusLoading ? (
            <div className="h-44 rounded bg-light-surface-container-low animate-pulse" />
          ) : (
            <>
              {requiresSetup && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-fullname" className="text-[13px] font-medium text-light-on-surface">
                    Full name
                  </label>
                  <input
                    id="admin-fullname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Dr. Ananya Sharma"
                    className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-email" className="text-[13px] font-medium text-light-on-surface">
                  Institutional email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="coordinator@campus.edu.in"
                  className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-password" className="text-[13px] font-medium text-light-on-surface">
                  {requiresSetup ? 'Create password (min. 8 characters)' : 'Password'}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={requiresSetup ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={requiresSetup ? 'Choose a strong password' : 'Enter your password'}
                    className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 pl-3 pr-10 focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 text-light-on-surface-variant hover:text-light-primary p-1"
                  >
                    {showPassword ? (
                      <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="rounded bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 flex items-start gap-2.5">
                <Shield className="w-[18px] h-[18px] text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
                <span className="text-[13px] text-light-on-surface-variant">
                  Role-based access and {timeoutMinutes}-minute inactivity timeouts are enforced. All updates are recorded in the audit log.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60"
              >
                {submitting
                  ? 'Verifying...'
                  : requiresSetup
                    ? 'Create admin account & sign in'
                    : 'Sign in to admin portal'}
              </button>
            </>
          )}
        </form>

        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to public directory</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
