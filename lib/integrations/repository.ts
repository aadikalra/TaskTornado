import type { RateLimiterBackend } from './rate-limit';
import type { IntegrationPresetId, IntegrationScope } from './scopes';
import type {
  ActivityLogRecord,
  AssessmentRecord,
  AssignmentRecord,
  CalendarEventRecord,
  ChangeLogRecord,
  ClassRecord,
  IdempotencyRecord,
  IntegrationCredentialRecord,
  OAuthAuthorizationCodeRecord,
  OAuthClientRecord,
  OAuthRefreshTokenRecord,
  ReminderRuleRecord,
  UserPreferencesRecord,
  UserProfileRecord,
  WebhookDeliveryRecord,
  WebhookRecord,
} from './types';

export interface IntegrationRepository {
  readonly rateLimiter: RateLimiterBackend;

  // Profile & Eligibility
  getProfileById(userId: string): Promise<UserProfileRecord | null>;
  hasApprovedMinorConsent(userId: string, consentVersion: string): Promise<boolean>;

  // Preferences
  getPreferences(userId: string): Promise<UserPreferencesRecord>;
  upsertPreferences(
    userId: string,
    patch: Partial<Omit<UserPreferencesRecord, 'user_id' | 'created_at' | 'updated_at'>>
  ): Promise<UserPreferencesRecord>;

  // Credentials
  findCredentialByTokenHash(tokenHash: string): Promise<IntegrationCredentialRecord | null>;
  listCredentials(userId: string): Promise<IntegrationCredentialRecord[]>;
  createCredential(input: {
    user_id: string;
    name: string;
    description?: string | null;
    credential_type: 'pat' | 'oauth';
    oauth_client_id?: string | null;
    token_prefix: string;
    token_hash: string;
    scopes: IntegrationScope[];
    preset: IntegrationPresetId;
    resource_audience?: string | null;
    expires_at?: string | null;
  }): Promise<IntegrationCredentialRecord>;
  revokeCredential(userId: string, credentialId: string): Promise<IntegrationCredentialRecord | null>;
  touchCredentialUsage(credentialId: string, ipHash: string | null): Promise<void>;

  // OAuth 2.1
  createOAuthClient(client: Omit<OAuthClientRecord, 'created_at'>): Promise<OAuthClientRecord>;
  getOAuthClient(clientId: string): Promise<OAuthClientRecord | null>;
  createAuthorizationCode(
    record: Omit<OAuthAuthorizationCodeRecord, 'created_at' | 'consumed_at'>
  ): Promise<OAuthAuthorizationCodeRecord>;
  consumeAuthorizationCode(codeHash: string): Promise<OAuthAuthorizationCodeRecord | null>;
  createRefreshToken(
    record: Omit<OAuthRefreshTokenRecord, 'id' | 'created_at' | 'rotated_at' | 'revoked_at'>
  ): Promise<OAuthRefreshTokenRecord>;
  findRefreshTokenByHash(tokenHash: string): Promise<OAuthRefreshTokenRecord | null>;
  markRefreshTokenRotated(id: string): Promise<void>;
  revokeRefreshTokensByCredential(credentialId: string): Promise<void>;
  updateCredentialTokenHash(
    credentialId: string,
    tokenPrefix: string,
    tokenHash: string,
    expiresAt: string | null
  ): Promise<void>;

  // Idempotency
  findIdempotencyKey(
    userId: string,
    method: string,
    path: string,
    key: string
  ): Promise<IdempotencyRecord | null>;
  saveIdempotencyKey(
    record: Omit<IdempotencyRecord, 'id' | 'created_at'>
  ): Promise<void>;

  // Classes
  listClasses(userId: string): Promise<ClassRecord[]>;
  getClassById(userId: string, classId: string): Promise<ClassRecord | null>;
  findClassByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<ClassRecord | null>;
  createClass(
    userId: string,
    input: Partial<ClassRecord> & { name: string }
  ): Promise<ClassRecord>;
  updateClass(
    userId: string,
    classId: string,
    patch: Partial<ClassRecord>,
    expectedVersion?: number
  ): Promise<{ record: ClassRecord | null; conflict: boolean }>;
  deleteClass(userId: string, classId: string): Promise<boolean>;

  // Assignments
  listAssignments(userId: string): Promise<AssignmentRecord[]>;
  getAssignmentById(userId: string, assignmentId: string): Promise<AssignmentRecord | null>;
  findAssignmentByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<AssignmentRecord | null>;
  createAssignment(
    userId: string,
    input: Omit<
      AssignmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssignmentRecord>;
  updateAssignment(
    userId: string,
    assignmentId: string,
    patch: Partial<AssignmentRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: AssignmentRecord | null; conflict: boolean }>;
  deleteAssignment(
    userId: string,
    assignmentId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean>;

  // Assessments
  listAssessments(userId: string): Promise<AssessmentRecord[]>;
  getAssessmentById(userId: string, assessmentId: string): Promise<AssessmentRecord | null>;
  createAssessment(
    userId: string,
    input: Omit<
      AssessmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssessmentRecord>;
  updateAssessment(
    userId: string,
    assessmentId: string,
    patch: Partial<AssessmentRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: AssessmentRecord | null; conflict: boolean }>;
  deleteAssessment(
    userId: string,
    assessmentId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean>;

  // Calendar events
  listCalendarEvents(userId: string): Promise<CalendarEventRecord[]>;
  getCalendarEventById(
    userId: string,
    eventId: string
  ): Promise<CalendarEventRecord | null>;
  createCalendarEvent(
    userId: string,
    input: Omit<
      CalendarEventRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<CalendarEventRecord>;
  updateCalendarEvent(
    userId: string,
    eventId: string,
    patch: Partial<CalendarEventRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: CalendarEventRecord | null; conflict: boolean }>;
  deleteCalendarEvent(
    userId: string,
    eventId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean>;

  // Reminder rules
  listReminderRules(userId: string): Promise<ReminderRuleRecord[]>;
  getReminderRuleById(
    userId: string,
    ruleId: string
  ): Promise<ReminderRuleRecord | null>;
  upsertReminderRule(
    userId: string,
    input: Omit<ReminderRuleRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>
  ): Promise<ReminderRuleRecord>;
  updateReminderRule(
    userId: string,
    ruleId: string,
    patch: Partial<ReminderRuleRecord>
  ): Promise<ReminderRuleRecord | null>;
  deleteReminderRule(userId: string, ruleId: string): Promise<boolean>;

  // Change log & Activity log
  listChanges(
    userId: string,
    options: {
      sinceSeq?: number;
      sinceTimestamp?: string;
      resourceTypes?: ChangeLogRecord['resource_type'][];
      limit: number;
    }
  ): Promise<{ items: ChangeLogRecord[]; latestSeq: number }>;
  recordActivity(
    entry: Omit<ActivityLogRecord, 'id' | 'created_at' | 'undone_at'>
  ): Promise<ActivityLogRecord>;
  listActivity(
    userId: string,
    options?: { credentialId?: string; limit?: number }
  ): Promise<ActivityLogRecord[]>;
  getActivityById(
    userId: string,
    activityId: string
  ): Promise<ActivityLogRecord | null>;
  markActivityUndone(userId: string, activityId: string): Promise<void>;

  // Webhooks
  listWebhooks(userId: string): Promise<WebhookRecord[]>;
  getWebhookById(userId: string, webhookId: string): Promise<WebhookRecord | null>;
  createWebhook(
    userId: string,
    input: Omit<
      WebhookRecord,
      | 'id'
      | 'user_id'
      | 'failure_count'
      | 'last_triggered_at'
      | 'last_status_code'
      | 'created_at'
      | 'updated_at'
    >
  ): Promise<WebhookRecord>;
  updateWebhook(
    userId: string,
    webhookId: string,
    patch: Partial<WebhookRecord>
  ): Promise<WebhookRecord | null>;
  deleteWebhook(userId: string, webhookId: string): Promise<boolean>;
  recordWebhookDelivery(
    delivery: Omit<WebhookDeliveryRecord, 'id' | 'delivered_at'>
  ): Promise<WebhookDeliveryRecord>;
  listWebhookDeliveries(
    userId: string,
    webhookId: string,
    limit?: number
  ): Promise<WebhookDeliveryRecord[]>;
}
