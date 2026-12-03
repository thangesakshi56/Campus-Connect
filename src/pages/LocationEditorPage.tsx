import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import {
  ApiError,
  createAdminLocation,
  deactivateAdminLocation,
  fetchAdminLocation,
  updateAdminLocation,
} from '../lib/api';
import { Link, useAuth, useRouter } from '../lib/router';
import type { LocationStatus, RouteStep } from '../types';

interface EditableRoute {
  start_point_code: string;
  estimated_minutes: number;
  distance_meters: number;
  steps: RouteStep[];
}

export function LocationEditorPage({ locationId }: { locationId?: string }) {
  const isNew = !locationId || locationId === 'new';
  const { session, expireSession } = useAuth();
  const { navigate } = useRouter();

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [changeReason, setChangeReason] = useState('');

  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [version, setVersion] = useState<number>(1);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `loc_${crypto.randomUUID()}`
      : `loc_${Date.now()}`
  );

  // Form fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [categorySlug, setCategorySlug] = useState('facilities');
  const [building, setBuilding] = useState('');
  const [floorRoom, setFloorRoom] = useState('');
  const [shortSummary, setShortSummary] = useState('');
  const [description, setDescription] = useState('');
  const [landmarkCues, setLandmarkCues] = useState('');
  const [aliases, setAliases] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [dataOwner, setDataOwner] = useState('Campus Coordinator');
  const [accessibilityVerified, setAccessibilityVerified] = useState(false);
  const [accessibilityNote, setAccessibilityNote] = useState('');
  const [status, setStatus] = useState<LocationStatus>('draft');
  const [restrictionReason, setRestrictionReason] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [routes, setRoutes] = useState<EditableRoute[]>([
    {
      start_point_code: 'GATE-01',
      estimated_minutes: 4,
      distance_meters: 300,
      steps: [{ instruction: '', landmark: '' }],
    },
  ]);

  const loadRecord = async () => {
    if (!session || isNew || !locationId) return;
    setLoading(true);
    setError(null);
    setConflictNotice(null);
    try {
      const res = await fetchAdminLocation(session.token, locationId);
      const loc = res.location;
      setName(loc.name);
      setCode(loc.code);
      setCategorySlug(loc.category_slug);
      setBuilding(loc.building);
      setFloorRoom(loc.floor_room || '');
      setShortSummary(loc.short_summary);
      setDescription(loc.description || '');
      setLandmarkCues(loc.landmark_cues || '');
      setAliases(loc.aliases || '');
      setOpeningHours(loc.opening_hours || '');
      setContactInfo(loc.contact_info || '');
      setDataOwner(loc.data_owner);
      setAccessibilityVerified(loc.accessibility_verified);
      setAccessibilityNote(loc.accessibility_note || '');
      setStatus(loc.status);
      setRestrictionReason(loc.restriction_reason || '');
      setIsFeatured(loc.is_featured);
      setSavedSlug(loc.slug);
      setVersion(loc.version);

      if (res.routes.length > 0) {
        setRoutes(
          res.routes.map((rt) => ({
            start_point_code: rt.start_point_code,
            estimated_minutes: rt.estimated_minutes,
            distance_meters: rt.distance_meters,
            steps: rt.steps.length > 0 ? rt.steps : [{ instruction: '', landmark: '' }],
          }))
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession(err.message);
        navigate('/admin/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load location record.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) {
      navigate('/admin/login');
      return;
    }
    if (!isNew) {
      void loadRecord();
    }
  }, [session?.token, locationId]);

  if (!session) return null;

  const canPublish = session.user.role === 'campus_admin' || session.user.role === 'super_admin';

  function buildPayload(targetStatus: LocationStatus) {
    const cleanedRoutes = routes
      .map((r) => ({
        ...r,
        steps: r.steps.filter((s) => s.instruction.trim().length > 0),
      }))
      .filter((r) => r.steps.length > 0);

    return {
      name,
      code,
      category_slug: categorySlug,
      building,
      floor_room: floorRoom,
      short_summary: shortSummary,
      description,
      landmark_cues: landmarkCues,
      aliases,
      opening_hours: openingHours,
      contact_info: contactInfo,
      data_owner: dataOwner,
      accessibility_verified: accessibilityVerified,
      accessibility_note: accessibilityNote,
      status: targetStatus,
      restriction_reason: restrictionReason,
      is_featured: isFeatured,
      expectedVersion: isNew ? undefined : version,
      change_reason: changeReason || undefined,
      routes: cleanedRoutes,
    };
  }

  async function saveWithStatus(targetStatus: LocationStatus) {
    if (!session) return;
    setSaving(true);
    setError(null);
    setConflictNotice(null);
    setStatusBanner(null);

    try {
      const payload = buildPayload(targetStatus);
      if (isNew) {
        const res = await createAdminLocation(session.token, payload, idempotencyKey);
        setStatusBanner(
          targetStatus === 'draft'
            ? 'Draft saved. Not yet visible on the public directory.'
            : 'Published to public directory. Audit event recorded.'
        );
        navigate(`/admin/locations/${res.location.id}`);
      } else if (locationId) {
        const res = await updateAdminLocation(session.token, locationId, payload);
        setVersion(res.location.version);
        setStatus(res.location.status);
        setSavedSlug(res.location.slug);
        setStatusBanner(
          targetStatus === 'draft'
            ? 'Draft saved. Public version remains unchanged until published.'
            : 'Published to public directory. Audit event recorded.'
        );
      }
      setShowPublishModal(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession(err.message);
        navigate('/admin/login');
        return;
      }
      if (err instanceof ApiError && err.status === 409 && err.data?.latestRecord) {
        setConflictNotice(err.message);
        setShowPublishModal(false);
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Save failed. Verify required fields and try again.');
      setShowPublishModal(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate() {
    if (!session || isNew || !locationId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await deactivateAdminLocation(
        session.token,
        locationId,
        changeReason || 'Deactivated from location editor'
      );
      setStatus('inactive');
      setVersion(res.version);
      setStatusBanner('Record marked inactive and hidden from public search. Audit event logged.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to deactivate record.');
    } finally {
      setSaving(false);
    }
  }

  function updateStep(routeIdx: number, stepIdx: number, field: 'instruction' | 'landmark', val: string) {
    setRoutes((prev) =>
      prev.map((rt, rI) =>
        rI !== routeIdx
          ? rt
          : {
              ...rt,
              steps: rt.steps.map((st, sI) => (sI !== stepIdx ? st : { ...st, [field]: val })),
            }
      )
    );
  }

  return (
    <AdminShell activeNav="editor">
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-light-primary hover:underline mb-2"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to dashboard</span>
            </Link>
            <h1 className="font-headline text-[28px] leading-[34px] md:text-[36px] md:leading-[44px] font-semibold text-light-on-surface">
              {isNew ? 'Add campus location' : 'Edit campus location'}
            </h1>
          </div>
          {!isNew && (
            <span className="font-mono text-[12px] text-light-primary bg-light-surface-variant px-2.5 py-1 rounded-sm tabular-nums">
              ID: {code || locationId} · v{version}
            </span>
          )}
        </div>

        {statusBanner && (
          <div
            role="status"
            className="rounded bg-light-surface-variant border border-light-outline-variant px-4 py-3 flex items-center justify-between gap-4"
          >
            <span className="text-[13px] font-medium text-light-primary">{statusBanner}</span>
            {savedSlug && status !== 'inactive' && status !== 'draft' && (
              <Link to={`/destination/${savedSlug}`} className="text-[12px] font-medium text-light-primary hover:underline whitespace-nowrap">
                View public page
              </Link>
            )}
          </div>
        )}

        {conflictNotice && (
          <div
            role="alert"
            className="rounded bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-warning">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[13px] font-medium">{conflictNotice}</p>
            </div>
            <button
              type="button"
              onClick={loadRecord}
              className="px-4 py-1.5 rounded bg-light-primary text-light-on-primary text-[12px] font-medium shrink-0"
            >
              Reload latest version
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 text-[13px] font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="h-96 rounded bg-light-surface-container-lowest border border-light-outline-variant animate-pulse" />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canPublish) {
                void saveWithStatus('draft');
              } else {
                setShowPublishModal(true);
              }
            }}
            className="rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 md:p-8 flex flex-col gap-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-name" className="text-[13px] font-medium text-light-on-surface">
                  Destination name
                </label>
                <input
                  id="loc-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Central Library — Main Reading Hall"
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-code" className="text-[13px] font-medium text-light-on-surface">
                  Room / location code
                </label>
                <input
                  id="loc-code"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="LIB-01"
                  className="rounded border border-light-outline-variant bg-light-surface font-mono text-[14px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-category" className="text-[13px] font-medium text-light-on-surface">
                  Category
                </label>
                <select
                  id="loc-category"
                  value={categorySlug}
                  onChange={(e) => setCategorySlug(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                >
                  <option value="facilities">Libraries & Halls</option>
                  <option value="departments">Departments</option>
                  <option value="labs">Labs & Workshops</option>
                  <option value="services">Student Services</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-building" className="text-[13px] font-medium text-light-on-surface">
                  Building
                </label>
                <input
                  id="loc-building"
                  type="text"
                  required
                  value={building}
                  onChange={(e) => setBuilding(e.target.value)}
                  placeholder="Academic Block A"
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-floor" className="text-[13px] font-medium text-light-on-surface">
                  Floor & room (optional)
                </label>
                <input
                  id="loc-floor"
                  type="text"
                  value={floorRoom}
                  onChange={(e) => setFloorRoom(e.target.value)}
                  placeholder="Ground & 1st Floor"
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-owner" className="text-[13px] font-medium text-light-on-surface">
                  Accountable data owner
                </label>
                <input
                  id="loc-owner"
                  type="text"
                  required
                  value={dataOwner}
                  onChange={(e) => setDataOwner(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="loc-summary" className="text-[13px] font-medium text-light-on-surface">
                Short directory summary
              </label>
              <input
                id="loc-summary"
                type="text"
                required
                maxLength={260}
                value={shortSummary}
                onChange={(e) => setShortSummary(e.target.value)}
                placeholder="One-line summary shown in search results"
                className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="loc-desc" className="text-[13px] font-medium text-light-on-surface">
                Verified landmark cues
              </label>
              <textarea
                id="loc-desc"
                rows={3}
                value={landmarkCues}
                onChange={(e) => setLandmarkCues(e.target.value)}
                placeholder="Visible landmarks and building entrance cues..."
                className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-hours" className="text-[13px] font-medium text-light-on-surface">
                  Opening hours (optional)
                </label>
                <input
                  id="loc-hours"
                  type="text"
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="Mon–Sat, 08:00–20:00"
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="loc-contact" className="text-[13px] font-medium text-light-on-surface">
                  Approved public contact (optional)
                </label>
                <input
                  id="loc-contact"
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="+91 11 2659 7100"
                  className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="loc-aliases" className="text-[13px] font-medium text-light-on-surface">
                Search aliases (comma-separated)
              </label>
              <input
                id="loc-aliases"
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder="library, reading room, study hall"
                className="rounded border border-light-outline-variant bg-light-surface text-[15px] py-2.5 px-3 focus:outline-none focus:border-light-primary"
              />
            </div>

            {/* Accessibility & Restriction Flags */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-light-outline-variant">
              <div className="flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 text-[14px] font-medium text-light-on-surface">
                  <input
                    type="checkbox"
                    checked={accessibilityVerified}
                    onChange={(e) => setAccessibilityVerified(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span>Accessibility route verified by survey</span>
                </label>
                {accessibilityVerified && (
                  <input
                    type="text"
                    value={accessibilityNote}
                    onChange={(e) => setAccessibilityNote(e.target.value)}
                    placeholder="e.g. Step-free ramp on West colonnade"
                    className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-3"
                  />
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[13px] font-medium text-light-on-surface">
                  Publication status
                </label>
                <select
                  value={status}
                  disabled={!canPublish}
                  onChange={(e) => setStatus(e.target.value as LocationStatus)}
                  className="rounded border border-light-outline-variant bg-light-surface text-[14px] py-2 px-3 disabled:opacity-60"
                >
                  <option value="published">Published (public)</option>
                  <option value="draft">Draft (internal only)</option>
                  <option value="temporarily_restricted">Temporarily restricted</option>
                  <option value="inactive">Inactive (hidden)</option>
                </select>
                {status === 'temporarily_restricted' && (
                  <input
                    type="text"
                    value={restrictionReason}
                    onChange={(e) => setRestrictionReason(e.target.value)}
                    placeholder="Reason & expected reopening date..."
                    className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-3"
                  />
                )}
              </div>
            </div>

            {/* Route Steps Editor */}
            <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
                    Verified route steps
                  </h2>
                  <p className="text-[12px] text-light-on-surface-variant">
                    Maintain step-by-step walking directions from campus starting points.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRoutes((prev) => [
                      ...prev,
                      {
                        start_point_code: 'PLAZA-01',
                        estimated_minutes: 3,
                        distance_meters: 180,
                        steps: [{ instruction: '', landmark: '' }],
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant text-[12px] font-medium text-light-primary hover:bg-light-surface-container-low"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add starting point</span>
                </button>
              </div>

              {routes.map((rt, rIdx) => (
                <div
                  key={rIdx}
                  className="rounded bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col gap-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={rt.start_point_code}
                      onChange={(e) =>
                        setRoutes((prev) =>
                          prev.map((item, idx) =>
                            idx === rIdx ? { ...item, start_point_code: e.target.value } : item
                          )
                        )
                      }
                      className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5"
                    >
                      <option value="GATE-01">Main Gate Security Post (GATE-01)</option>
                      <option value="PLAZA-01">Central Courtyard Flagpole (PLAZA-01)</option>
                      <option value="GATE-02">North Hostel Walkway (GATE-02)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={rt.estimated_minutes}
                      onChange={(e) =>
                        setRoutes((prev) =>
                          prev.map((item, idx) =>
                            idx === rIdx ? { ...item, estimated_minutes: Number(e.target.value) } : item
                          )
                        )
                      }
                      aria-label="Estimated minutes"
                      className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5 tabular-nums"
                    />
                    <input
                      type="number"
                      min={10}
                      max={5000}
                      value={rt.distance_meters}
                      onChange={(e) =>
                        setRoutes((prev) =>
                          prev.map((item, idx) =>
                            idx === rIdx ? { ...item, distance_meters: Number(e.target.value) } : item
                          )
                        )
                      }
                      aria-label="Distance in meters"
                      className="rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5 tabular-nums"
                    />
                  </div>

                  {rt.steps.map((st, sIdx) => (
                    <div key={sIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={st.instruction}
                        onChange={(e) => updateStep(rIdx, sIdx, 'instruction', e.target.value)}
                        placeholder={`Step ${sIdx + 1} instruction...`}
                        className="sm:col-span-7 rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5"
                      />
                      <input
                        type="text"
                        value={st.landmark || ''}
                        onChange={(e) => updateStep(rIdx, sIdx, 'landmark', e.target.value)}
                        placeholder="Landmark cue (optional)"
                        className="sm:col-span-4 rounded border border-light-outline-variant bg-light-surface text-[13px] py-2 px-2.5"
                      />
                      <button
                        type="button"
                        aria-label="Remove step"
                        onClick={() =>
                          setRoutes((prev) =>
                            prev.map((item, idx) =>
                              idx === rIdx
                                ? { ...item, steps: item.steps.filter((_, i) => i !== sIdx) }
                                : item
                            )
                          )
                        }
                        className="sm:col-span-1 inline-flex items-center justify-center p-2 text-light-on-surface-variant hover:text-light-error"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setRoutes((prev) =>
                        prev.map((item, idx) =>
                          idx === rIdx
                            ? { ...item, steps: [...item.steps, { instruction: '', landmark: '' }] }
                            : item
                        )
                      )
                    }
                    className="self-start text-[12px] font-medium text-light-primary hover:underline"
                  >
                    + Add walking step
                  </button>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="pt-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
              {!isNew && canPublish && status !== 'inactive' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeactivate}
                  className="px-4 py-2.5 rounded border border-light-outline-variant text-light-error text-[13px] font-medium hover:bg-light-error-container"
                >
                  Deactivate record
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveWithStatus('draft')}
                  className="px-5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-[15px] font-medium hover:bg-light-surface-container-low"
                >
                  Save draft
                </button>
                {canPublish && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary text-[15px] font-medium hover:bg-light-primary-container transition-colors duration-150"
                  >
                    Preview & publish
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* Confirmation Modal before Publishing (FR-ADM-004) */}
        {showPublishModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-publish-title"
            className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-lg rounded bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-4">
              <h2 id="confirm-publish-title" className="font-headline text-[22px] font-semibold text-light-on-surface">
                Confirm publication to public directory
              </h2>
              <p className="text-[14px] text-light-on-surface-variant">
                Review these verified details before making changes live for students and visitors:
              </p>
              <div className="rounded bg-light-surface-container-low border border-light-outline-variant p-4 text-[13px] flex flex-col gap-1.5">
                <div>
                  <span className="font-medium text-light-on-surface-variant">Destination:</span>{' '}
                  <span className="font-semibold text-light-on-surface">{name} ({code})</span>
                </div>
                <div>
                  <span className="font-medium text-light-on-surface-variant">Building:</span>{' '}
                  <span>{building}{floorRoom ? ` · ${floorRoom}` : ''}</span>
                </div>
                <div>
                  <span className="font-medium text-light-on-surface-variant">Target status:</span>{' '}
                  <span className="font-semibold text-light-primary">
                    {status === 'temporarily_restricted' ? 'Temporarily restricted' : 'Published'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="audit-reason" className="text-[13px] font-medium text-light-on-surface">
                  Audit change note (optional)
                </label>
                <input
                  id="audit-reason"
                  type="text"
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="e.g. Verified room hours with department office"
                  className="rounded border border-light-outline-variant bg-light-surface text-[14px] py-2 px-3"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPublishModal(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant text-[14px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    saveWithStatus(status === 'temporarily_restricted' ? 'temporarily_restricted' : 'published')
                  }
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary text-[14px] font-medium hover:bg-light-primary-container"
                >
                  {saving ? 'Publishing...' : 'Confirm & publish'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
