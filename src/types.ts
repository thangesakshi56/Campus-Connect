export type LocationStatus = 'published' | 'draft' | 'temporarily_restricted' | 'inactive';

export type AdminRole = 'super_admin' | 'campus_admin' | 'content_editor';

export type IssueType = 'incorrect' | 'missing' | 'blocked';

export type IssueStatus = 'submitted' | 'under_review' | 'resolved' | 'rejected';

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  count: number;
}

export interface StartingPoint {
  code: string;
  name: string;
  landmark: string;
  map_x: number;
  map_y: number;
}

export interface RouteStep {
  instruction: string;
  landmark?: string;
}

export interface RouteRecord {
  id: string;
  location_id: string;
  start_point_code: string;
  start_point_name?: string;
  estimated_minutes: number;
  distance_meters: number;
  steps: RouteStep[];
  is_verified: boolean;
  updated_at: string;
}

export interface LocationRecord {
  id: string;
  slug: string;
  code: string;
  name: string;
  aliases: string;
  category_slug: string;
  category_name?: string;
  building: string;
  floor_room: string | null;
  short_summary: string;
  description: string | null;
  landmark_cues: string | null;
  opening_hours: string | null;
  contact_info: string | null;
  accessibility_verified: boolean;
  accessibility_note: string | null;
  status: LocationStatus;
  restriction_reason: string | null;
  data_owner: string;
  last_verified_at: string;
  is_featured: boolean;
  map_x: number;
  map_y: number;
  version: number;
  updated_at: string;
  updated_by: string;
  has_verified_route?: boolean;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning';
  valid_from: string;
  valid_until: string;
  status: 'draft' | 'published' | 'expired';
  created_by: string;
  created_at: string;
}

export interface IssueReportRecord {
  id: string;
  destination_id: string | null;
  destination_name: string;
  issue_type: IssueType;
  details: string;
  reporter_email?: string | null;
  status: IssueStatus;
  internal_note: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditEventRecord {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_code: string | null;
  before_summary: string | null;
  after_summary: string | null;
  reason: string | null;
  result: string;
  correlation_id: string;
  created_at: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface AuthSession {
  token: string;
  user: {
    id: string;
    email: string;
    full_name: string;
    role: AdminRole;
  };
  expiresAt: string;
  timeoutMinutes: number;
}
