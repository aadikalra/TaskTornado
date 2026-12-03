import type { IntegrationPresetId, IntegrationScope } from './scopes';
import type { UrgencyBucket } from './timezone';
import type { WebhookEventType } from './webhook-security';

export type PriorityLevel = 'low' | 'medium' | 'high';
export type AssignmentType =
  | 'homework'
  | 'reading'
  | 'worksheet'
  | 'project'
  | 'lab'
  | 'essay'
  | 'problem_set'
  | 'practice'
  | 'other';
export type AssessmentType =
  | 'ALPHA'
  | 'BETA'
  | 'exam'
  | 'quiz'
  | 'midterm'
  | 'final'
  | 'project'
  | 'presentation';
export type PreparationStatus =
  | 'not_started'
  | 'reviewing'
  | 'practicing'
  | 'ready'
  | 'completed';
export type AssessmentImportance = 'low' | 'medium' | 'high' | 'critical';
export type DateConfidence = 'confirmed' | 'tentative';
export type ExternalSubmissionStatus =
  | 'unknown'
  | 'not_submitted'
  | 'turned_in'
  | 'returned'
  | 'reclaimed';
export type SyncStatus = 'synced' | 'pending' | 'conflict' | 'disconnected';
export type CalendarEventType =
  | 'study_session'
  | 'class_event'
  | 'deadline'
  | 'exam_prep'
  | 'personal'
  | 'school_event'
  | 'other';

export interface ReminderPreferences {
  enabled: boolean;
  delivery_mode: 'external_agent' | 'in_app' | 'both';
  assignment_lead_minutes: number[];
  assessment_evening_before: {
    enabled: boolean;
    local_time: string;
  };
  assessment_lead_days: number[];
  quiet_hours: {
    enabled: boolean;
    start: string;
    end: string;
  };
}

export interface UserPreferencesRecord {
  user_id: string;
  timezone: string;
  week_starts_on: number;
  date_format: string;
  time_format: '12h' | '24h';
  reminder_preferences: ReminderPreferences;
  created_at: string;
  updated_at: string;
}

export interface UserProfileRecord {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  account_type: string;
  country_code: string | null;
  date_of_birth: string | null;
  age_group: string | null;
  parental_consent_status: string;
  created_at: string;
  updated_at: string | null;
}

export interface ClassRecord {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  icon: string | null;
  grade?: number | null;
  target_grade?: string | null;
  grade_data?: unknown;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  version: number;
  is_shared?: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface HomeworkLinkItem {
  id: string;
  url: string;
  title?: string;
}

export interface HomeworkSubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface AssignmentRecord {
  id: string;
  user_id: string;
  class_id: string;
  title: string;
  description: string | null;
  personal_notes: string | null;
  due_date: string;
  due_date_only: boolean;
  due_date_local: string | null;
  due_time_local: string | null;
  due_timezone: string | null;
  priority: string;
  assignment_type: string;
  estimated_minutes: number | null;
  completed: boolean;
  completed_at: string | null;
  pinned: boolean;
  links: HomeworkLinkItem[];
  subtasks: HomeworkSubtaskItem[];
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_course_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  external_submission_status: string;
  user_modified_at: string | null;
  version: number;
  created_at: string;
  updated_at: string | null;
}

export interface StudyMaterialLink {
  url: string;
  title?: string;
}

export interface AssessmentRecord {
  id: string;
  user_id: string;
  class_id: string;
  title: string;
  description: string | null;
  test_date: string;
  test_time: string | null;
  all_day: boolean;
  scheduled_timezone: string | null;
  test_type: string;
  topics: string[];
  study_materials: StudyMaterialLink[];
  review_guide_links: StudyMaterialLink[];
  preparation_status: PreparationStatus;
  importance: AssessmentImportance;
  date_confidence: DateConfidence;
  status: string;
  priority: string;
  location: string | null;
  duration: number | null;
  notes: string | null;
  personal_notes: string | null;
  score: number | null;
  max_score: number | null;
  grade: string | null;
  weight: number | null;
  completed_at: string | null;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_course_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  user_modified_at: string | null;
  version: number;
  created_at: string;
  updated_at: string | null;
}

export interface CalendarEventRecord {
  id: string;
  user_id: string;
  class_id: string | null;
  title: string;
  description: string | null;
  personal_notes: string | null;
  event_type: CalendarEventType;
  location: string | null;
  color: string | null;
  all_day: boolean;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  start_at: string;
  end_at: string | null;
  timezone: string;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ReminderRuleRecord {
  id: string;
  user_id: string;
  resource_type: 'assignment' | 'assessment' | 'calendar_event';
  resource_id: string;
  enabled: boolean;
  delivery_mode: 'external_agent' | 'in_app' | 'both';
  lead_minutes: number[] | null;
  evening_before_time: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationCredentialRecord {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  credential_type: 'pat' | 'oauth';
  oauth_client_id: string | null;
  token_prefix: string;
  token_hash: string;
  scopes: IntegrationScope[];
  preset: IntegrationPresetId;
  resource_audience: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  last_used_ip_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface OAuthClientRecord {
  client_id: string;
  client_name: string;
  client_uri: string | null;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: string;
  client_secret_hash: string | null;
  scope: string | null;
  is_dynamic: boolean;
  created_at: string;
}

export interface OAuthAuthorizationCodeRecord {
  code_hash: string;
  client_id: string;
  user_id: string;
  redirect_uri: string;
  scopes: IntegrationScope[];
  code_challenge: string;
  code_challenge_method: string;
  resource: string | null;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

export interface OAuthRefreshTokenRecord {
  id: string;
  token_hash: string;
  credential_id: string;
  client_id: string;
  user_id: string;
  scopes: IntegrationScope[];
  resource: string | null;
  expires_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface IdempotencyRecord {
  id: string;
  user_id: string;
  credential_id: string | null;
  idempotency_key: string;
  method: string;
  path: string;
  request_hash: string;
  status_code: number;
  response_body: unknown;
  created_at: string;
  expires_at: string;
}

export interface ChangeLogRecord {
  seq: number;
  user_id: string;
  resource_type:
    | 'class'
    | 'assignment'
    | 'assessment'
    | 'calendar_event'
    | 'preferences'
    | 'reminder';
  resource_id: string;
  operation: 'created' | 'updated' | 'completed' | 'reopened' | 'deleted';
  resource_version: number;
  actor_type: 'user' | 'integration' | 'system';
  credential_id: string | null;
  changed_fields: string[];
  summary: Record<string, unknown>;
  occurred_at: string;
}

export interface ActivityLogRecord {
  id: string;
  user_id: string;
  credential_id: string | null;
  integration_name: string;
  channel: 'rest' | 'mcp' | 'oauth' | 'ui';
  operation: string;
  resource_type: string;
  resource_id: string | null;
  resource_title: string | null;
  summary: string;
  reversible: boolean;
  undo_payload: Record<string, unknown> | null;
  undone_at: string | null;
  created_at: string;
}

export interface WebhookRecord {
  id: string;
  user_id: string;
  credential_id: string | null;
  name: string;
  url: string;
  events: WebhookEventType[];
  encrypted_secret: string;
  secret_prefix: string;
  enabled: boolean;
  failure_count: number;
  last_triggered_at: string | null;
  last_status_code: number | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhook_id: string;
  user_id: string;
  event_id: string;
  event_type: WebhookEventType;
  attempt: number;
  status: 'delivered' | 'failed' | 'skipped';
  response_status: number | null;
  duration_ms: number | null;
  error_message: string | null;
  delivered_at: string;
}

export interface IntegrationAuthContext {
  userId: string;
  credentialId: string;
  integrationName: string;
  credentialType: 'pat' | 'oauth' | 'session';
  scopes: IntegrationScope[];
  channel: 'rest' | 'mcp' | 'ui';
  oauthClientId?: string | null;
  rateLimitHeaders?: Record<string, string>;
}

export interface ApiClass {
  id: string;
  name: string;
  color: string | null;
  icon: string | null;
  is_shared: boolean;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  version: number;
  created_at: string;
  updated_at: string | null;
  grade?: number | null;
  target_grade?: string | null;
  grade_percentage?: number;
}

export interface ApiAssignment {
  id: string;
  class_id: string;
  class_name: string | null;
  title: string;
  description: string | null;
  personal_notes: string | null;
  priority: string;
  assignment_type: string;
  estimated_minutes: number | null;
  completed: boolean;
  completed_at: string | null;
  pinned: boolean;
  due_date_only: boolean;
  due_date: string;
  due_time: string | null;
  due_timezone: string;
  due_at: string | null;
  due_at_local: string;
  effective_due_at: string;
  minutes_until_due: number;
  urgency_bucket: UrgencyBucket;
  links: HomeworkLinkItem[];
  subtasks: HomeworkSubtaskItem[];
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_course_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  external_submission_status: string;
  user_modified_at: string | null;
  version: number;
  created_at: string;
  updated_at: string | null;
}

export interface ApiAssessment {
  id: string;
  kind: 'assessment';
  class_id: string;
  class_name: string | null;
  title: string;
  description: string | null;
  assessment_type: string;
  all_day: boolean;
  scheduled_date: string;
  scheduled_time: string | null;
  scheduled_timezone: string;
  scheduled_at: string | null;
  scheduled_at_local: string;
  duration_minutes: number | null;
  location: string | null;
  topics: string[];
  study_materials: StudyMaterialLink[];
  review_guide_links: StudyMaterialLink[];
  preparation_status: PreparationStatus;
  importance: AssessmentImportance;
  date_confidence: DateConfidence;
  status: string;
  priority: string;
  notes: string | null;
  personal_notes: string | null;
  completed_at: string | null;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_course_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  user_modified_at: string | null;
  version: number;
  created_at: string;
  updated_at: string | null;
  score?: number | null;
  max_score?: number | null;
  grade?: string | null;
  weight?: number | null;
  score_percentage?: number;
}

export interface ApiCalendarEvent {
  id: string;
  class_id: string | null;
  class_name: string | null;
  title: string;
  description: string | null;
  personal_notes: string | null;
  event_type: CalendarEventType;
  location: string | null;
  color: string | null;
  all_day: boolean;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  start_at: string;
  end_at: string | null;
  timezone: string;
  source_provider: string;
  external_id: string | null;
  external_account_id: string | null;
  external_url: string | null;
  last_synced_at: string | null;
  external_updated_at: string | null;
  sync_status: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    limit: number;
    has_more: boolean;
    next_cursor: string | null;
    total_count?: number;
  };
}
