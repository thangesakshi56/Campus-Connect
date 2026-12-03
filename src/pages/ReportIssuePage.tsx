import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { PublicShell } from '../components/PublicShell';
import { ApiError, submitIssueReport, trackEvent } from '../lib/api';
import { Link, useRouter } from '../lib/router';

export function ReportIssuePage() {
  const { search } = useRouter();
  const params = new URLSearchParams(search);
  const initialDest = params.get('destination') || '';
  const initialDestId = params.get('destinationId') || null;

  const [issueType, setIssueType] = useState<'incorrect' | 'missing' | 'blocked'>(
    initialDest ? 'incorrect' : 'incorrect'
  );
  const [destinationName, setDestinationName] = useState(initialDest);
  const [details, setDetails] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `rep_${crypto.randomUUID()}`
      : `rep_${Date.now()}`
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!destinationName.trim()) {
      setError('Enter the destination or building name.');
      return;
    }
    if (details.trim().length < 5) {
      setError('Please describe the issue concisely (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await submitIssueReport(
        {
          issue_type: issueType,
          destination_name: destinationName.trim(),
          destination_id: initialDestId,
          details: details.trim(),
          reporter_email: reporterEmail.trim() || undefined,
        },
        idempotencyKey
      );
      trackEvent('issue_report_submitted', {
        issue_type: issueType,
        destination_id: initialDestId,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicShell activeNav="report">
      <div className="max-w-2xl w-full mx-auto px-4 md:px-8 py-8 md:py-12 flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline mb-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to home</span>
          </Link>
          <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
            Report a location issue
          </h1>
          <p className="text-[15px] text-light-on-surface-variant">
            Let the Campus Coordinator know if a room number changed, a walkway is blocked, or a destination is missing.
          </p>
        </div>

        {submitted ? (
          <div className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center flex flex-col items-center gap-4">
            <span className="w-12 h-12 rounded-full bg-light-surface-variant text-success flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </span>
            <h2 className="font-title text-[20px] font-semibold text-light-on-surface">
              Report submitted for review
            </h2>
            <p className="text-[15px] text-light-on-surface-variant max-w-md">
              Thank you. The Campus Coordinator will verify this update before publishing it to the directory.
            </p>
            <Link
              to="/directory"
              className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container"
            >
              Return to directory
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 md:p-8 flex flex-col gap-6"
          >
            {error && (
              <div
                role="alert"
                className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="issue-type" className="text-[13px] font-medium text-light-on-surface">
                Issue type
              </label>
              <select
                id="issue-type"
                value={issueType}
                onChange={(e) => setIssueType(e.target.value as 'incorrect' | 'missing' | 'blocked')}
                required
                className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              >
                <option value="incorrect">Incorrect room, hours, or building details</option>
                <option value="missing">Missing campus destination</option>
                <option value="blocked">Closed entrance or blocked walkway</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="issue-destination" className="text-[13px] font-medium text-light-on-surface">
                Destination name
              </label>
              <input
                id="issue-destination"
                type="text"
                required
                maxLength={140}
                value={destinationName}
                onChange={(e) => setDestinationName(e.target.value)}
                placeholder="e.g. Central Library (LIB-01)"
                className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="issue-details" className="text-[13px] font-medium text-light-on-surface">
                  What needs to be updated?
                </label>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  {details.length}/500
                </span>
              </div>
              <textarea
                id="issue-details"
                rows={4}
                required
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe the correction or missing location clearly..."
                className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reporter-email" className="text-[13px] font-medium text-light-on-surface">
                Optional contact email (private)
              </label>
              <input
                id="reporter-email"
                type="email"
                maxLength={160}
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="Only visible to authorized campus staff"
                className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
              <span className="text-[12px] text-light-on-surface-variant">
                Never displayed publicly on any campus directory page.
              </span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <Link
                to="/"
                className="px-5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-[15px] font-medium hover:bg-light-surface-container-low"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </PublicShell>
  );
}
