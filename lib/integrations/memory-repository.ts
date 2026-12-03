import { randomUUID } from 'node:crypto';

// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { MemoryRateLimiter } from './rate-limit.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { DEFAULT_TIMEZONE } from './timezone.ts';
import type { IntegrationRepository } from './repository';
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
  ReminderPreferences,
  ReminderRuleRecord,
  UserPreferencesRecord,
  UserProfileRecord,
  WebhookDeliveryRecord,
  WebhookRecord,
} from './types';

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  enabled: true,
  delivery_mode: 'external_agent',
  assignment_lead_minutes: [4320, 1440, 720, 180, 60, 30, 10, 5, 1],
  assessment_evening_before: {
    enabled: true,
    local_time: '18:00',
  },
  assessment_lead_days: [7, 3, 1],
  quiet_hours: {
    enabled: false,
    start: '22:00',
    end: '07:00',
  },
};

export class MemoryIntegrationRepository implements IntegrationRepository {
  readonly rateLimiter = new MemoryRateLimiter();

  readonly profiles = new Map<string, UserProfileRecord>();
  readonly approvedConsents = new Map<string, Set<string>>();
  readonly preferences = new Map<string, UserPreferencesRecord>();
  readonly credentials = new Map<string, IntegrationCredentialRecord>();
  readonly oauthClients = new Map<string, OAuthClientRecord>();
  readonly oauthCodes = new Map<string, OAuthAuthorizationCodeRecord>();
  readonly oauthRefreshTokens = new Map<string, OAuthRefreshTokenRecord>();
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();
  readonly classes = new Map<string, ClassRecord>();
  readonly sharedClassMembers = new Map<string, Set<string>>();
  readonly assignments = new Map<string, AssignmentRecord>();
  readonly assessments = new Map<string, AssessmentRecord>();
  readonly calendarEvents = new Map<string, CalendarEventRecord>();
  readonly reminderRules = new Map<string, ReminderRuleRecord>();
  readonly changeLog: ChangeLogRecord[] = [];
  readonly activityLog: ActivityLogRecord[] = [];
  readonly webhooks = new Map<string, WebhookRecord>();
  readonly webhookDeliveries: WebhookDeliveryRecord[] = [];
  private seqCounter = 0;

  seedProfile(profile: Partial<UserProfileRecord> & { id: string; email: string }): UserProfileRecord {
    const now = new Date().toISOString();
    const record: UserProfileRecord = {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name ?? 'Test Student',
      avatar_url: profile.avatar_url ?? null,
      account_type: profile.account_type ?? 'student',
      country_code: profile.country_code !== undefined ? profile.country_code : 'US',
      date_of_birth:
        profile.date_of_birth !== undefined ? profile.date_of_birth : '2008-05-15',
      age_group: profile.age_group !== undefined ? profile.age_group : 'adult',
      parental_consent_status: profile.parental_consent_status ?? 'not_required',
      created_at: profile.created_at ?? now,
      updated_at: profile.updated_at ?? now,
    };
    this.profiles.set(record.id, record);
    return record;
  }

  seedApprovedMinorConsent(userId: string, version: string): void {
    const set = this.approvedConsents.get(userId) ?? new Set<string>();
    set.add(version);
    this.approvedConsents.set(userId, set);
  }

  seedSharedClassMember(classId: string, userId: string): void {
    const set = this.sharedClassMembers.get(classId) ?? new Set<string>();
    set.add(userId);
    this.sharedClassMembers.set(classId, set);
  }

  private nextSeq(): number {
    this.seqCounter += 1;
    return this.seqCounter;
  }

  private pushChange(entry: Omit<ChangeLogRecord, 'seq' | 'occurred_at'>): void {
    this.changeLog.push({
      ...entry,
      seq: this.nextSeq(),
      occurred_at: new Date().toISOString(),
    });
  }

  async getProfileById(userId: string): Promise<UserProfileRecord | null> {
    return this.profiles.get(userId) ?? null;
  }

  async hasApprovedMinorConsent(
    userId: string,
    consentVersion: string
  ): Promise<boolean> {
    return this.approvedConsents.get(userId)?.has(consentVersion) ?? false;
  }

  async getPreferences(userId: string): Promise<UserPreferencesRecord> {
    const existing = this.preferences.get(userId);
    if (existing) return structuredClone(existing);
    const now = new Date().toISOString();
    const created: UserPreferencesRecord = {
      user_id: userId,
      timezone: DEFAULT_TIMEZONE,
      week_starts_on: 1,
      date_format: 'MMM d, yyyy',
      time_format: '12h',
      reminder_preferences: structuredClone(DEFAULT_REMINDER_PREFERENCES),
      created_at: now,
      updated_at: now,
    };
    this.preferences.set(userId, created);
    return structuredClone(created);
  }

  async upsertPreferences(
    userId: string,
    patch: Partial<Omit<UserPreferencesRecord, 'user_id' | 'created_at' | 'updated_at'>>
  ): Promise<UserPreferencesRecord> {
    const current = await this.getPreferences(userId);
    const updated: UserPreferencesRecord = {
      ...current,
      ...patch,
      reminder_preferences: patch.reminder_preferences
        ? {
            ...current.reminder_preferences,
            ...patch.reminder_preferences,
            assessment_evening_before: {
              ...current.reminder_preferences.assessment_evening_before,
              ...(patch.reminder_preferences.assessment_evening_before ?? {}),
            },
            quiet_hours: {
              ...current.reminder_preferences.quiet_hours,
              ...(patch.reminder_preferences.quiet_hours ?? {}),
            },
          }
        : current.reminder_preferences,
      updated_at: new Date().toISOString(),
    };
    this.preferences.set(userId, updated);
    this.pushChange({
      user_id: userId,
      resource_type: 'preferences',
      resource_id: userId,
      operation: 'updated',
      resource_version: 1,
      actor_type: 'integration',
      credential_id: null,
      changed_fields: Object.keys(patch),
      summary: { timezone: updated.timezone },
    });
    return structuredClone(updated);
  }

  async findCredentialByTokenHash(
    tokenHash: string
  ): Promise<IntegrationCredentialRecord | null> {
    for (const cred of this.credentials.values()) {
      if (cred.token_hash === tokenHash) return structuredClone(cred);
    }
    return null;
  }

  async listCredentials(userId: string): Promise<IntegrationCredentialRecord[]> {
    return Array.from(this.credentials.values())
      .filter((c) => c.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((c) => structuredClone(c));
  }

  async createCredential(input: {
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
  }): Promise<IntegrationCredentialRecord> {
    const now = new Date().toISOString();
    const record: IntegrationCredentialRecord = {
      id: randomUUID(),
      user_id: input.user_id,
      name: input.name,
      description: input.description ?? null,
      credential_type: input.credential_type,
      oauth_client_id: input.oauth_client_id ?? null,
      token_prefix: input.token_prefix,
      token_hash: input.token_hash,
      scopes: [...input.scopes],
      preset: input.preset,
      resource_audience: input.resource_audience ?? null,
      expires_at: input.expires_at ?? null,
      revoked_at: null,
      last_used_at: null,
      last_used_ip_hash: null,
      created_at: now,
      updated_at: now,
    };
    this.credentials.set(record.id, record);
    return structuredClone(record);
  }

  async revokeCredential(
    userId: string,
    credentialId: string
  ): Promise<IntegrationCredentialRecord | null> {
    const existing = this.credentials.get(credentialId);
    if (!existing || existing.user_id !== userId) return null;
    existing.revoked_at = existing.revoked_at ?? new Date().toISOString();
    existing.updated_at = new Date().toISOString();
    return structuredClone(existing);
  }

  async touchCredentialUsage(
    credentialId: string,
    ipHash: string | null
  ): Promise<void> {
    const existing = this.credentials.get(credentialId);
    if (!existing) return;
    existing.last_used_at = new Date().toISOString();
    existing.last_used_ip_hash = ipHash;
  }

  async createOAuthClient(
    client: Omit<OAuthClientRecord, 'created_at'>
  ): Promise<OAuthClientRecord> {
    const record: OAuthClientRecord = {
      ...client,
      created_at: new Date().toISOString(),
    };
    this.oauthClients.set(record.client_id, record);
    return structuredClone(record);
  }

  async getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
    const client = this.oauthClients.get(clientId);
    return client ? structuredClone(client) : null;
  }

  async createAuthorizationCode(
    record: Omit<OAuthAuthorizationCodeRecord, 'created_at' | 'consumed_at'>
  ): Promise<OAuthAuthorizationCodeRecord> {
    const created: OAuthAuthorizationCodeRecord = {
      ...record,
      consumed_at: null,
      created_at: new Date().toISOString(),
    };
    this.oauthCodes.set(created.code_hash, created);
    return structuredClone(created);
  }

  async consumeAuthorizationCode(
    codeHash: string
  ): Promise<OAuthAuthorizationCodeRecord | null> {
    const existing = this.oauthCodes.get(codeHash);
    if (!existing || existing.consumed_at) return null;
    existing.consumed_at = new Date().toISOString();
    return structuredClone(existing);
  }

  async createRefreshToken(
    record: Omit<
      OAuthRefreshTokenRecord,
      'id' | 'created_at' | 'rotated_at' | 'revoked_at'
    >
  ): Promise<OAuthRefreshTokenRecord> {
    const created: OAuthRefreshTokenRecord = {
      ...record,
      id: randomUUID(),
      rotated_at: null,
      revoked_at: null,
      created_at: new Date().toISOString(),
    };
    this.oauthRefreshTokens.set(created.id, created);
    return structuredClone(created);
  }

  async findRefreshTokenByHash(
    tokenHash: string
  ): Promise<OAuthRefreshTokenRecord | null> {
    for (const token of this.oauthRefreshTokens.values()) {
      if (token.token_hash === tokenHash) return structuredClone(token);
    }
    return null;
  }

  async markRefreshTokenRotated(id: string): Promise<void> {
    const existing = this.oauthRefreshTokens.get(id);
    if (existing) existing.rotated_at = new Date().toISOString();
  }

  async revokeRefreshTokensByCredential(credentialId: string): Promise<void> {
    const now = new Date().toISOString();
    for (const token of this.oauthRefreshTokens.values()) {
      if (token.credential_id === credentialId && !token.revoked_at) {
        token.revoked_at = now;
      }
    }
  }

  async updateCredentialTokenHash(
    credentialId: string,
    tokenPrefix: string,
    tokenHash: string,
    expiresAt: string | null
  ): Promise<void> {
    const existing = this.credentials.get(credentialId);
    if (!existing) return;
    existing.token_prefix = tokenPrefix;
    existing.token_hash = tokenHash;
    existing.expires_at = expiresAt;
    existing.updated_at = new Date().toISOString();
  }

  async findIdempotencyKey(
    userId: string,
    method: string,
    path: string,
    key: string
  ): Promise<IdempotencyRecord | null> {
    const mapKey = `${userId}:${method}:${path}:${key}`;
    const existing = this.idempotencyKeys.get(mapKey);
    if (!existing) return null;
    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      this.idempotencyKeys.delete(mapKey);
      return null;
    }
    return structuredClone(existing);
  }

  async saveIdempotencyKey(
    record: Omit<IdempotencyRecord, 'id' | 'created_at'>
  ): Promise<void> {
    const mapKey = `${record.user_id}:${record.method}:${record.path}:${record.idempotency_key}`;
    this.idempotencyKeys.set(mapKey, {
      ...record,
      id: randomUUID(),
      created_at: new Date().toISOString(),
    });
  }

  private canAccessClass(userId: string, cls: ClassRecord): boolean {
    if (cls.user_id === userId) return true;
    return this.sharedClassMembers.get(cls.id)?.has(userId) ?? false;
  }

  async listClasses(userId: string): Promise<ClassRecord[]> {
    return Array.from(this.classes.values())
      .filter((cls) => this.canAccessClass(userId, cls))
      .map((cls) => ({
        ...structuredClone(cls),
        is_shared: (this.sharedClassMembers.get(cls.id)?.size ?? 0) > 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getClassById(userId: string, classId: string): Promise<ClassRecord | null> {
    const cls = this.classes.get(classId);
    if (!cls || !this.canAccessClass(userId, cls)) return null;
    return {
      ...structuredClone(cls),
      is_shared: (this.sharedClassMembers.get(cls.id)?.size ?? 0) > 0,
    };
  }

  async findClassByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<ClassRecord | null> {
    for (const cls of this.classes.values()) {
      if (
        cls.user_id === userId &&
        cls.source_provider === sourceProvider &&
        cls.external_id === externalId &&
        (cls.external_account_id ?? '') === (externalAccountId ?? '')
      ) {
        return structuredClone(cls);
      }
    }
    return null;
  }

  async createClass(
    userId: string,
    input: Partial<ClassRecord> & { name: string }
  ): Promise<ClassRecord> {
    if (input.external_id && input.source_provider) {
      const dup = await this.findClassByExternal(
        userId,
        input.source_provider,
        input.external_id,
        input.external_account_id
      );
      if (dup) throw new Error('Duplicate external class.');
    }
    const now = new Date().toISOString();
    const record: ClassRecord = {
      id: randomUUID(),
      user_id: userId,
      name: input.name,
      color: input.color ?? '#3182CE',
      icon: input.icon ?? 'BookOpen01',
      grade: input.grade ?? null,
      target_grade: input.target_grade ?? null,
      grade_data: input.grade_data ?? null,
      source_provider: input.source_provider ?? 'manual',
      external_id: input.external_id ?? null,
      external_account_id: input.external_account_id ?? null,
      external_url: input.external_url ?? null,
      last_synced_at: input.last_synced_at ?? null,
      external_updated_at: input.external_updated_at ?? null,
      sync_status: input.sync_status ?? 'synced',
      version: 1,
      created_at: now,
      updated_at: now,
    };
    this.classes.set(record.id, record);
    this.pushChange({
      user_id: userId,
      resource_type: 'class',
      resource_id: record.id,
      operation: 'created',
      resource_version: record.version,
      actor_type: 'integration',
      credential_id: null,
      changed_fields: ['name'],
      summary: { name: record.name },
    });
    return structuredClone(record);
  }

  async updateClass(
    userId: string,
    classId: string,
    patch: Partial<ClassRecord>,
    expectedVersion?: number
  ): Promise<{ record: ClassRecord | null; conflict: boolean }> {
    const existing = this.classes.get(classId);
    if (!existing || existing.user_id !== userId) {
      return { record: null, conflict: false };
    }
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return { record: structuredClone(existing), conflict: true };
    }
    const updated: ClassRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      version: existing.version + 1,
      updated_at: new Date().toISOString(),
    };
    this.classes.set(classId, updated);
    this.pushChange({
      user_id: userId,
      resource_type: 'class',
      resource_id: updated.id,
      operation: 'updated',
      resource_version: updated.version,
      actor_type: 'integration',
      credential_id: null,
      changed_fields: Object.keys(patch),
      summary: { name: updated.name },
    });
    return { record: structuredClone(updated), conflict: false };
  }

  async deleteClass(userId: string, classId: string): Promise<boolean> {
    const existing = this.classes.get(classId);
    if (!existing) return false;
    if (existing.user_id !== userId) {
      const members = this.sharedClassMembers.get(classId);
      if (members?.has(userId)) {
        members.delete(userId);
        return true;
      }
      return false;
    }
    this.classes.delete(classId);
    for (const [id, hw] of this.assignments.entries()) {
      if (hw.class_id === classId) this.assignments.delete(id);
    }
    for (const [id, t] of this.assessments.entries()) {
      if (t.class_id === classId) this.assessments.delete(id);
    }
    this.pushChange({
      user_id: userId,
      resource_type: 'class',
      resource_id: classId,
      operation: 'deleted',
      resource_version: existing.version,
      actor_type: 'integration',
      credential_id: null,
      changed_fields: [],
      summary: { name: existing.name },
    });
    return true;
  }

  private canAccessClassContent(userId: string, ownerId: string, classId: string): boolean {
    if (ownerId === userId) return true;
    return this.sharedClassMembers.get(classId)?.has(userId) ?? false;
  }

  async listAssignments(userId: string): Promise<AssignmentRecord[]> {
    return Array.from(this.assignments.values())
      .filter((hw) => this.canAccessClassContent(userId, hw.user_id, hw.class_id))
      .map((hw) => structuredClone(hw));
  }

  async getAssignmentById(
    userId: string,
    assignmentId: string
  ): Promise<AssignmentRecord | null> {
    const hw = this.assignments.get(assignmentId);
    if (!hw || !this.canAccessClassContent(userId, hw.user_id, hw.class_id)) {
      return null;
    }
    return structuredClone(hw);
  }

  async findAssignmentByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<AssignmentRecord | null> {
    for (const hw of this.assignments.values()) {
      if (
        hw.user_id === userId &&
        hw.source_provider === sourceProvider &&
        hw.external_id === externalId &&
        (hw.external_account_id ?? '') === (externalAccountId ?? '')
      ) {
        return structuredClone(hw);
      }
    }
    return null;
  }

  async createAssignment(
    userId: string,
    input: Omit<
      AssignmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssignmentRecord> {
    if (input.external_id && input.source_provider) {
      const dup = await this.findAssignmentByExternal(
        userId,
        input.source_provider,
        input.external_id,
        input.external_account_id
      );
      if (dup) throw new Error('Duplicate external assignment.');
    }
    const now = new Date().toISOString();
    const record: AssignmentRecord = {
      ...input,
      id: randomUUID(),
      user_id: userId,
      version: 1,
      user_modified_at: actorContext?.actor === 'user' ? now : null,
      created_at: now,
      updated_at: now,
    };
    this.assignments.set(record.id, record);
    this.pushChange({
      user_id: userId,
      resource_type: 'assignment',
      resource_id: record.id,
      operation: 'created',
      resource_version: record.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: ['title', 'due_date'],
      summary: {
        title: record.title,
        class_id: record.class_id,
        completed: record.completed,
        source_provider: record.source_provider,
      },
    });
    return structuredClone(record);
  }

  async updateAssignment(
    userId: string,
    assignmentId: string,
    patch: Partial<AssignmentRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: AssignmentRecord | null; conflict: boolean }> {
    const existing = this.assignments.get(assignmentId);
    if (!existing || !this.canAccessClassContent(userId, existing.user_id, existing.class_id)) {
      return { record: null, conflict: false };
    }
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: structuredClone(existing), conflict: true };
    }
    const now = new Date().toISOString();
    const actor = options?.actor ?? 'integration';
    const updated: AssignmentRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      version: existing.version + 1,
      user_modified_at: actor === 'user' ? now : existing.user_modified_at,
      updated_at: now,
    };
    this.assignments.set(assignmentId, updated);

    let operation: ChangeLogRecord['operation'] = 'updated';
    if (!existing.completed && updated.completed) operation = 'completed';
    else if (existing.completed && !updated.completed) operation = 'reopened';

    this.pushChange({
      user_id: existing.user_id,
      resource_type: 'assignment',
      resource_id: updated.id,
      operation,
      resource_version: updated.version,
      actor_type: actor,
      credential_id: options?.credentialId ?? null,
      changed_fields: Object.keys(patch),
      summary: {
        title: updated.title,
        class_id: updated.class_id,
        completed: updated.completed,
        source_provider: updated.source_provider,
      },
    });
    return { record: structuredClone(updated), conflict: false };
  }

  async deleteAssignment(
    userId: string,
    assignmentId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean> {
    const existing = this.assignments.get(assignmentId);
    if (!existing || !this.canAccessClassContent(userId, existing.user_id, existing.class_id)) {
      return false;
    }
    this.assignments.delete(assignmentId);
    this.pushChange({
      user_id: existing.user_id,
      resource_type: 'assignment',
      resource_id: assignmentId,
      operation: 'deleted',
      resource_version: existing.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: [],
      summary: { title: existing.title },
    });
    return true;
  }

  async listAssessments(userId: string): Promise<AssessmentRecord[]> {
    return Array.from(this.assessments.values())
      .filter((t) => this.canAccessClassContent(userId, t.user_id, t.class_id))
      .map((t) => structuredClone(t));
  }

  async getAssessmentById(
    userId: string,
    assessmentId: string
  ): Promise<AssessmentRecord | null> {
    const existing = this.assessments.get(assessmentId);
    if (!existing || !this.canAccessClassContent(userId, existing.user_id, existing.class_id)) {
      return null;
    }
    return structuredClone(existing);
  }

  async createAssessment(
    userId: string,
    input: Omit<
      AssessmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssessmentRecord> {
    const now = new Date().toISOString();
    const record: AssessmentRecord = {
      ...input,
      id: randomUUID(),
      user_id: userId,
      version: 1,
      user_modified_at: actorContext?.actor === 'user' ? now : null,
      created_at: now,
      updated_at: now,
    };
    this.assessments.set(record.id, record);
    this.pushChange({
      user_id: userId,
      resource_type: 'assessment',
      resource_id: record.id,
      operation: 'created',
      resource_version: record.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: ['title', 'test_date'],
      summary: {
        title: record.title,
        class_id: record.class_id,
        test_date: record.test_date,
        test_type: record.test_type,
      },
    });
    return structuredClone(record);
  }

  async updateAssessment(
    userId: string,
    assessmentId: string,
    patch: Partial<AssessmentRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: AssessmentRecord | null; conflict: boolean }> {
    const existing = this.assessments.get(assessmentId);
    if (!existing || !this.canAccessClassContent(userId, existing.user_id, existing.class_id)) {
      return { record: null, conflict: false };
    }
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: structuredClone(existing), conflict: true };
    }
    const now = new Date().toISOString();
    const actor = options?.actor ?? 'integration';
    const updated: AssessmentRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      version: existing.version + 1,
      user_modified_at: actor === 'user' ? now : existing.user_modified_at,
      updated_at: now,
    };
    this.assessments.set(assessmentId, updated);
    this.pushChange({
      user_id: existing.user_id,
      resource_type: 'assessment',
      resource_id: updated.id,
      operation: 'updated',
      resource_version: updated.version,
      actor_type: actor,
      credential_id: options?.credentialId ?? null,
      changed_fields: Object.keys(patch),
      summary: {
        title: updated.title,
        class_id: updated.class_id,
        test_date: updated.test_date,
        test_type: updated.test_type,
      },
    });
    return { record: structuredClone(updated), conflict: false };
  }

  async deleteAssessment(
    userId: string,
    assessmentId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean> {
    const existing = this.assessments.get(assessmentId);
    if (!existing || !this.canAccessClassContent(userId, existing.user_id, existing.class_id)) {
      return false;
    }
    this.assessments.delete(assessmentId);
    this.pushChange({
      user_id: existing.user_id,
      resource_type: 'assessment',
      resource_id: assessmentId,
      operation: 'deleted',
      resource_version: existing.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: [],
      summary: { title: existing.title },
    });
    return true;
  }

  async listCalendarEvents(userId: string): Promise<CalendarEventRecord[]> {
    return Array.from(this.calendarEvents.values())
      .filter((ev) => ev.user_id === userId)
      .map((ev) => structuredClone(ev));
  }

  async getCalendarEventById(
    userId: string,
    eventId: string
  ): Promise<CalendarEventRecord | null> {
    const ev = this.calendarEvents.get(eventId);
    if (!ev || ev.user_id !== userId) return null;
    return structuredClone(ev);
  }

  async createCalendarEvent(
    userId: string,
    input: Omit<
      CalendarEventRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<CalendarEventRecord> {
    const now = new Date().toISOString();
    const record: CalendarEventRecord = {
      ...input,
      id: randomUUID(),
      user_id: userId,
      version: 1,
      created_at: now,
      updated_at: now,
    };
    this.calendarEvents.set(record.id, record);
    this.pushChange({
      user_id: userId,
      resource_type: 'calendar_event',
      resource_id: record.id,
      operation: 'created',
      resource_version: record.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: ['title', 'start_date'],
      summary: { title: record.title, start_date: record.start_date },
    });
    return structuredClone(record);
  }

  async updateCalendarEvent(
    userId: string,
    eventId: string,
    patch: Partial<CalendarEventRecord>,
    options?: {
      expectedVersion?: number;
      actor?: 'user' | 'integration';
      credentialId?: string | null;
    }
  ): Promise<{ record: CalendarEventRecord | null; conflict: boolean }> {
    const existing = this.calendarEvents.get(eventId);
    if (!existing || existing.user_id !== userId) {
      return { record: null, conflict: false };
    }
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: structuredClone(existing), conflict: true };
    }
    const updated: CalendarEventRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      version: existing.version + 1,
      updated_at: new Date().toISOString(),
    };
    this.calendarEvents.set(eventId, updated);
    this.pushChange({
      user_id: userId,
      resource_type: 'calendar_event',
      resource_id: updated.id,
      operation: 'updated',
      resource_version: updated.version,
      actor_type: options?.actor ?? 'integration',
      credential_id: options?.credentialId ?? null,
      changed_fields: Object.keys(patch),
      summary: { title: updated.title, start_date: updated.start_date },
    });
    return { record: structuredClone(updated), conflict: false };
  }

  async deleteCalendarEvent(
    userId: string,
    eventId: string,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<boolean> {
    const existing = this.calendarEvents.get(eventId);
    if (!existing || existing.user_id !== userId) return false;
    this.calendarEvents.delete(eventId);
    this.pushChange({
      user_id: userId,
      resource_type: 'calendar_event',
      resource_id: eventId,
      operation: 'deleted',
      resource_version: existing.version,
      actor_type: actorContext?.actor ?? 'integration',
      credential_id: actorContext?.credentialId ?? null,
      changed_fields: [],
      summary: { title: existing.title },
    });
    return true;
  }

  async listReminderRules(userId: string): Promise<ReminderRuleRecord[]> {
    return Array.from(this.reminderRules.values())
      .filter((r) => r.user_id === userId)
      .map((r) => structuredClone(r));
  }

  async getReminderRuleById(
    userId: string,
    ruleId: string
  ): Promise<ReminderRuleRecord | null> {
    const rule = this.reminderRules.get(ruleId);
    if (!rule || rule.user_id !== userId) return null;
    return structuredClone(rule);
  }

  async upsertReminderRule(
    userId: string,
    input: Omit<ReminderRuleRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>
  ): Promise<ReminderRuleRecord> {
    const now = new Date().toISOString();
    for (const existing of this.reminderRules.values()) {
      if (
        existing.user_id === userId &&
        existing.resource_type === input.resource_type &&
        existing.resource_id === input.resource_id
      ) {
        const updated: ReminderRuleRecord = {
          ...existing,
          ...input,
          updated_at: now,
        };
        this.reminderRules.set(existing.id, updated);
        return structuredClone(updated);
      }
    }
    const created: ReminderRuleRecord = {
      ...input,
      id: randomUUID(),
      user_id: userId,
      created_at: now,
      updated_at: now,
    };
    this.reminderRules.set(created.id, created);
    return structuredClone(created);
  }

  async updateReminderRule(
    userId: string,
    ruleId: string,
    patch: Partial<ReminderRuleRecord>
  ): Promise<ReminderRuleRecord | null> {
    const existing = this.reminderRules.get(ruleId);
    if (!existing || existing.user_id !== userId) return null;
    const updated: ReminderRuleRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      updated_at: new Date().toISOString(),
    };
    this.reminderRules.set(ruleId, updated);
    return structuredClone(updated);
  }

  async deleteReminderRule(userId: string, ruleId: string): Promise<boolean> {
    const existing = this.reminderRules.get(ruleId);
    if (!existing || existing.user_id !== userId) return false;
    return this.reminderRules.delete(ruleId);
  }

  async listChanges(
    userId: string,
    options: {
      sinceSeq?: number;
      sinceTimestamp?: string;
      resourceTypes?: ChangeLogRecord['resource_type'][];
      limit: number;
    }
  ): Promise<{ items: ChangeLogRecord[]; latestSeq: number }> {
    const userEntries = this.changeLog.filter((c) => c.user_id === userId);
    const latestSeq = userEntries.length
      ? userEntries[userEntries.length - 1].seq
      : 0;

    const filtered = userEntries.filter((entry) => {
      if (options.sinceSeq !== undefined && entry.seq <= options.sinceSeq) {
        return false;
      }
      if (
        options.sinceTimestamp &&
        entry.occurred_at < options.sinceTimestamp
      ) {
        return false;
      }
      if (
        options.resourceTypes &&
        options.resourceTypes.length > 0 &&
        !options.resourceTypes.includes(entry.resource_type)
      ) {
        return false;
      }
      return true;
    });

    return {
      items: filtered.slice(0, options.limit).map((item) => structuredClone(item)),
      latestSeq,
    };
  }

  async recordActivity(
    entry: Omit<ActivityLogRecord, 'id' | 'created_at' | 'undone_at'>
  ): Promise<ActivityLogRecord> {
    const created: ActivityLogRecord = {
      ...entry,
      id: randomUUID(),
      undone_at: null,
      created_at: new Date().toISOString(),
    };
    this.activityLog.unshift(created);
    return structuredClone(created);
  }

  async listActivity(
    userId: string,
    options?: { credentialId?: string; limit?: number }
  ): Promise<ActivityLogRecord[]> {
    const limit = options?.limit ?? 50;
    return this.activityLog
      .filter(
        (item) =>
          item.user_id === userId &&
          (!options?.credentialId || item.credential_id === options.credentialId)
      )
      .slice(0, limit)
      .map((item) => structuredClone(item));
  }

  async getActivityById(
    userId: string,
    activityId: string
  ): Promise<ActivityLogRecord | null> {
    const found = this.activityLog.find(
      (item) => item.id === activityId && item.user_id === userId
    );
    return found ? structuredClone(found) : null;
  }

  async markActivityUndone(userId: string, activityId: string): Promise<void> {
    const found = this.activityLog.find(
      (item) => item.id === activityId && item.user_id === userId
    );
    if (found) found.undone_at = new Date().toISOString();
  }

  async listWebhooks(userId: string): Promise<WebhookRecord[]> {
    return Array.from(this.webhooks.values())
      .filter((w) => w.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((w) => structuredClone(w));
  }

  async getWebhookById(
    userId: string,
    webhookId: string
  ): Promise<WebhookRecord | null> {
    const found = this.webhooks.get(webhookId);
    if (!found || found.user_id !== userId) return null;
    return structuredClone(found);
  }

  async createWebhook(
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
  ): Promise<WebhookRecord> {
    const now = new Date().toISOString();
    const record: WebhookRecord = {
      ...input,
      id: randomUUID(),
      user_id: userId,
      failure_count: 0,
      last_triggered_at: null,
      last_status_code: null,
      created_at: now,
      updated_at: now,
    };
    this.webhooks.set(record.id, record);
    return structuredClone(record);
  }

  async updateWebhook(
    userId: string,
    webhookId: string,
    patch: Partial<WebhookRecord>
  ): Promise<WebhookRecord | null> {
    const existing = this.webhooks.get(webhookId);
    if (!existing || existing.user_id !== userId) return null;
    const updated: WebhookRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      user_id: existing.user_id,
      updated_at: new Date().toISOString(),
    };
    this.webhooks.set(webhookId, updated);
    return structuredClone(updated);
  }

  async deleteWebhook(userId: string, webhookId: string): Promise<boolean> {
    const existing = this.webhooks.get(webhookId);
    if (!existing || existing.user_id !== userId) return false;
    return this.webhooks.delete(webhookId);
  }

  async recordWebhookDelivery(
    delivery: Omit<WebhookDeliveryRecord, 'id' | 'delivered_at'>
  ): Promise<WebhookDeliveryRecord> {
    const record: WebhookDeliveryRecord = {
      ...delivery,
      id: randomUUID(),
      delivered_at: new Date().toISOString(),
    };
    this.webhookDeliveries.unshift(record);
    return structuredClone(record);
  }

  async listWebhookDeliveries(
    userId: string,
    webhookId: string,
    limit = 25
  ): Promise<WebhookDeliveryRecord[]> {
    return this.webhookDeliveries
      .filter((d) => d.user_id === userId && d.webhook_id === webhookId)
      .slice(0, limit)
      .map((d) => structuredClone(d));
  }
}
