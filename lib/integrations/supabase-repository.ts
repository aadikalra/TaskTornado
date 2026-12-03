import { supabaseAdmin } from '@/lib/supabase/admin';
import { parseSubtasks } from '@/lib/homework-subtasks';
import { parseHomeworkLinks } from '@/lib/utils/homework-links';
import { parseStudyMaterials, serializeStudyMaterials } from '@/lib/utils/study-materials';
import type { Database, Json } from '@/types/database.types';
import type { RateLimiterBackend, RateLimitResult } from './rate-limit';
import type { IntegrationRepository } from './repository';
import type { IntegrationPresetId, IntegrationScope } from './scopes';
import { DEFAULT_TIMEZONE } from './timezone';
import type {
  ActivityLogRecord,
  AssessmentImportance,
  AssessmentRecord,
  AssignmentRecord,
  CalendarEventRecord,
  CalendarEventType,
  ChangeLogRecord,
  ClassRecord,
  DateConfidence,
  IdempotencyRecord,
  IntegrationCredentialRecord,
  OAuthAuthorizationCodeRecord,
  OAuthClientRecord,
  OAuthRefreshTokenRecord,
  PreparationStatus,
  ReminderPreferences,
  ReminderRuleRecord,
  UserPreferencesRecord,
  UserProfileRecord,
  WebhookDeliveryRecord,
  WebhookRecord,
} from './types';
import type { WebhookEventType } from './webhook-security';

export const DEFAULT_REMINDER_PREFS: ReminderPreferences = {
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

class SupabaseRateLimiter implements RateLimiterBackend {
  async consume(
    bucket: string,
    limit: number,
    windowSeconds: number
  ): Promise<RateLimitResult> {
    const { data, error } = await supabaseAdmin.rpc(
      'consume_integration_rate_limit',
      {
        p_bucket: bucket,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      }
    );
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      console.error('Rate limit RPC failed:', error);
      // Fail closed on unexpected rate limit RPC failure? Wait: keep available or return error.
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAtUnix: Math.floor(Date.now() / 1000) + windowSeconds,
        retryAfterSeconds: windowSeconds,
      };
    }
    const obj = data as Record<string, unknown>;
    return {
      allowed: Boolean(obj.allowed),
      limit: Number(obj.limit ?? limit),
      remaining: Number(obj.remaining ?? 0),
      resetAtUnix: Number(obj.reset_at_unix ?? Math.floor(Date.now() / 1000) + windowSeconds),
      retryAfterSeconds: Number(obj.retry_after_seconds ?? 0),
    };
  }
}

function mapClassRow(
  row: Database['public']['Tables']['classes']['Row'],
  isShared = false
): ClassRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    color: row.color,
    icon: row.icon,
    grade: row.grade ?? null,
    target_grade: row.target_grade ?? null,
    grade_data: row.grade_data ?? null,
    source_provider: row.source_provider || 'manual',
    external_id: row.external_id ?? null,
    external_account_id: row.external_account_id ?? null,
    external_url: row.external_url ?? null,
    last_synced_at: row.last_synced_at ?? null,
    external_updated_at: row.external_updated_at ?? null,
    sync_status: row.sync_status || 'synced',
    version: row.version ?? 1,
    is_shared: isShared,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapHomeworkRow(
  row: Database['public']['Tables']['homework']['Row']
): AssignmentRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    class_id: row.class_id,
    title: row.title,
    description: row.description,
    personal_notes: row.personal_notes ?? null,
    due_date: row.due_date,
    due_date_only: row.due_date_only ?? true,
    due_date_local: row.due_date_local ?? null,
    due_time_local: row.due_time_local ?? null,
    due_timezone: row.due_timezone ?? null,
    priority: row.priority || 'medium',
    assignment_type: row.assignment_type || 'homework',
    estimated_minutes: row.estimated_minutes ?? null,
    completed: Boolean(row.completed),
    completed_at: row.completed_at ?? null,
    pinned: Boolean(row.pinned),
    links: parseHomeworkLinks(row.links),
    subtasks: parseSubtasks(row.subtasks),
    source_provider: row.source_provider || 'manual',
    external_id: row.external_id ?? null,
    external_account_id: row.external_account_id ?? null,
    external_course_id: row.external_course_id ?? null,
    external_url: row.external_url ?? null,
    last_synced_at: row.last_synced_at ?? null,
    external_updated_at: row.external_updated_at ?? null,
    sync_status: row.sync_status || 'synced',
    external_submission_status: row.external_submission_status || 'unknown',
    user_modified_at: row.user_modified_at ?? null,
    version: row.version ?? 1,
    created_at: row.created_at || new Date(0).toISOString(),
    updated_at: row.updated_at,
  };
}

function mapTestRow(
  row: Database['public']['Tables']['tests']['Row']
): AssessmentRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    class_id: row.class_id,
    title: row.title,
    description: row.description,
    test_date: row.test_date,
    test_time: row.test_time,
    all_day: row.all_day ?? !row.test_time,
    scheduled_timezone: row.scheduled_timezone ?? null,
    test_type: row.test_type || 'exam',
    topics: row.topics ?? [],
    study_materials: parseStudyMaterials(row.study_materials),
    review_guide_links: parseStudyMaterials(row.review_guide_links),
    preparation_status: (row.preparation_status || 'not_started') as PreparationStatus,
    importance: (row.importance || 'medium') as AssessmentImportance,
    date_confidence: (row.date_confidence || 'confirmed') as DateConfidence,
    status: row.status || 'upcoming',
    priority: row.priority || 'medium',
    location: row.location,
    duration: row.duration,
    notes: row.notes,
    personal_notes: row.personal_notes ?? null,
    score: row.score,
    max_score: row.max_score,
    grade: row.grade,
    weight: row.weight,
    completed_at: row.completed_at,
    source_provider: row.source_provider || 'manual',
    external_id: row.external_id ?? null,
    external_account_id: row.external_account_id ?? null,
    external_course_id: row.external_course_id ?? null,
    external_url: row.external_url ?? null,
    last_synced_at: row.last_synced_at ?? null,
    external_updated_at: row.external_updated_at ?? null,
    sync_status: row.sync_status || 'synced',
    user_modified_at: row.user_modified_at ?? null,
    version: row.version ?? 1,
    created_at: row.created_at || new Date(0).toISOString(),
    updated_at: row.updated_at,
  };
}

function mapCalendarEventRow(
  row: Database['public']['Tables']['calendar_events']['Row']
): CalendarEventRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    class_id: row.class_id,
    title: row.title,
    description: row.description,
    personal_notes: row.personal_notes,
    event_type: row.event_type as CalendarEventType,
    location: row.location,
    color: row.color,
    all_day: row.all_day,
    start_date: row.start_date,
    end_date: row.end_date,
    start_time: row.start_time,
    end_time: row.end_time,
    start_at: row.start_at,
    end_at: row.end_at,
    timezone: row.timezone,
    source_provider: row.source_provider,
    external_id: row.external_id,
    external_account_id: row.external_account_id,
    external_url: row.external_url,
    last_synced_at: row.last_synced_at,
    external_updated_at: row.external_updated_at,
    sync_status: row.sync_status,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapCredentialRow(
  row: Database['public']['Tables']['integration_credentials']['Row']
): IntegrationCredentialRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    description: row.description,
    credential_type: row.credential_type as 'pat' | 'oauth',
    oauth_client_id: row.oauth_client_id,
    token_prefix: row.token_prefix,
    token_hash: row.token_hash,
    scopes: (row.scopes || []) as IntegrationScope[],
    preset: (row.preset || 'custom') as IntegrationPresetId,
    resource_audience: row.resource_audience,
    expires_at: row.expires_at,
    revoked_at: row.revoked_at,
    last_used_at: row.last_used_at,
    last_used_ip_hash: row.last_used_ip_hash,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export class SupabaseIntegrationRepository implements IntegrationRepository {
  readonly rateLimiter: RateLimiterBackend = new SupabaseRateLimiter();

  private async getSharedClassIds(userId: string): Promise<string[]> {
    const { data, error } = await supabaseAdmin
      .from('classroom_members')
      .select('class_id')
      .eq('user_id', userId);
    if (error || !data) return [];
    return data.map((row) => row.class_id);
  }

  private async getCollaborativeClassSet(): Promise<Set<string>> {
    const { data } = await supabaseAdmin
      .from('classroom_collaborations')
      .select('class_id');
    return new Set((data || []).map((r) => r.class_id));
  }

  async getProfileById(userId: string): Promise<UserProfileRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      email: data.email,
      full_name: data.full_name,
      avatar_url: data.avatar_url,
      account_type: data.account_type,
      country_code: data.country_code,
      date_of_birth: data.date_of_birth,
      age_group: data.age_group,
      parental_consent_status: data.parental_consent_status,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  async hasApprovedMinorConsent(
    userId: string,
    consentVersion: string
  ): Promise<boolean> {
    const { data, error } = await supabaseAdmin
      .from('parental_consent_requests')
      .select('id')
      .eq('student_id', userId)
      .eq('consent_version', consentVersion)
      .not('approved_at', 'is', null)
      .is('revoked_at', null)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  }

  async getPreferences(userId: string): Promise<UserPreferencesRecord> {
    const { data, error } = await supabaseAdmin
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      const now = new Date().toISOString();
      return {
        user_id: userId,
        timezone: DEFAULT_TIMEZONE,
        week_starts_on: 1,
        date_format: 'MMM d, yyyy',
        time_format: '12h',
        reminder_preferences: structuredClone(DEFAULT_REMINDER_PREFS),
        created_at: now,
        updated_at: now,
      };
    }
    const rawRem = (data.reminder_preferences || {}) as Partial<ReminderPreferences>;
    return {
      user_id: data.user_id,
      timezone: data.timezone || DEFAULT_TIMEZONE,
      week_starts_on: data.week_starts_on ?? 1,
      date_format: data.date_format || 'MMM d, yyyy',
      time_format: (data.time_format as '12h' | '24h') || '12h',
      reminder_preferences: {
        ...DEFAULT_REMINDER_PREFS,
        ...rawRem,
        assessment_evening_before: {
          ...DEFAULT_REMINDER_PREFS.assessment_evening_before,
          ...(rawRem.assessment_evening_before || {}),
        },
        quiet_hours: {
          ...DEFAULT_REMINDER_PREFS.quiet_hours,
          ...(rawRem.quiet_hours || {}),
        },
      },
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  async upsertPreferences(
    userId: string,
    patch: Partial<Omit<UserPreferencesRecord, 'user_id' | 'created_at' | 'updated_at'>>
  ): Promise<UserPreferencesRecord> {
    const current = await this.getPreferences(userId);
    const mergedReminderPrefs: ReminderPreferences = patch.reminder_preferences
      ? {
          ...current.reminder_preferences,
          ...patch.reminder_preferences,
          assessment_evening_before: {
            ...current.reminder_preferences.assessment_evening_before,
            ...(patch.reminder_preferences.assessment_evening_before || {}),
          },
          quiet_hours: {
            ...current.reminder_preferences.quiet_hours,
            ...(patch.reminder_preferences.quiet_hours || {}),
          },
        }
      : current.reminder_preferences;

    const { error } = await supabaseAdmin.from('user_preferences').upsert(
      {
        user_id: userId,
        timezone: patch.timezone ?? current.timezone,
        week_starts_on: patch.week_starts_on ?? current.week_starts_on,
        date_format: patch.date_format ?? current.date_format,
        time_format: patch.time_format ?? current.time_format,
        reminder_preferences: mergedReminderPrefs as unknown as Json,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    return this.getPreferences(userId);
  }

  async findCredentialByTokenHash(
    tokenHash: string
  ): Promise<IntegrationCredentialRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_credentials')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCredentialRow(data) : null;
  }

  async listCredentials(userId: string): Promise<IntegrationCredentialRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('integration_credentials')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapCredentialRow);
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
    const { data, error } = await supabaseAdmin
      .from('integration_credentials')
      .insert({
        user_id: input.user_id,
        name: input.name,
        description: input.description ?? null,
        credential_type: input.credential_type,
        oauth_client_id: input.oauth_client_id ?? null,
        token_prefix: input.token_prefix,
        token_hash: input.token_hash,
        scopes: input.scopes,
        preset: input.preset,
        resource_audience: input.resource_audience ?? null,
        expires_at: input.expires_at ?? null,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create credential');
    return mapCredentialRow(data);
  }

  async revokeCredential(
    userId: string,
    credentialId: string
  ): Promise<IntegrationCredentialRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_credentials')
      .update({
        revoked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', credentialId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    return data ? mapCredentialRow(data) : null;
  }

  async touchCredentialUsage(
    credentialId: string,
    ipHash: string | null
  ): Promise<void> {
    await supabaseAdmin
      .from('integration_credentials')
      .update({
        last_used_at: new Date().toISOString(),
        last_used_ip_hash: ipHash,
      })
      .eq('id', credentialId);
  }

  async createOAuthClient(
    client: Omit<OAuthClientRecord, 'created_at'>
  ): Promise<OAuthClientRecord> {
    const { data, error } = await supabaseAdmin
      .from('oauth_clients')
      .insert({
        client_id: client.client_id,
        client_name: client.client_name,
        client_uri: client.client_uri,
        redirect_uris: client.redirect_uris,
        grant_types: client.grant_types,
        response_types: client.response_types,
        token_endpoint_auth_method: client.token_endpoint_auth_method,
        client_secret_hash: client.client_secret_hash,
        scope: client.scope,
        is_dynamic: client.is_dynamic,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create OAuth client');
    return data;
  }

  async getOAuthClient(clientId: string): Promise<OAuthClientRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('oauth_clients')
      .select('*')
      .eq('client_id', clientId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async createAuthorizationCode(
    record: Omit<OAuthAuthorizationCodeRecord, 'created_at' | 'consumed_at'>
  ): Promise<OAuthAuthorizationCodeRecord> {
    const { data, error } = await supabaseAdmin
      .from('oauth_authorization_codes')
      .insert({
        code_hash: record.code_hash,
        client_id: record.client_id,
        user_id: record.user_id,
        redirect_uri: record.redirect_uri,
        scopes: record.scopes,
        code_challenge: record.code_challenge,
        code_challenge_method: record.code_challenge_method,
        resource: record.resource,
        expires_at: record.expires_at,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to save auth code');
    return {
      ...data,
      scopes: data.scopes as IntegrationScope[],
    };
  }

  async consumeAuthorizationCode(
    codeHash: string
  ): Promise<OAuthAuthorizationCodeRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('oauth_authorization_codes')
      .update({ consumed_at: new Date().toISOString() })
      .eq('code_hash', codeHash)
      .is('consumed_at', null)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      scopes: data.scopes as IntegrationScope[],
    };
  }

  async createRefreshToken(
    record: Omit<
      OAuthRefreshTokenRecord,
      'id' | 'created_at' | 'rotated_at' | 'revoked_at'
    >
  ): Promise<OAuthRefreshTokenRecord> {
    const { data, error } = await supabaseAdmin
      .from('oauth_refresh_tokens')
      .insert({
        token_hash: record.token_hash,
        credential_id: record.credential_id,
        client_id: record.client_id,
        user_id: record.user_id,
        scopes: record.scopes,
        resource: record.resource,
        expires_at: record.expires_at,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create refresh token');
    return {
      ...data,
      scopes: data.scopes as IntegrationScope[],
    };
  }

  async findRefreshTokenByHash(
    tokenHash: string
  ): Promise<OAuthRefreshTokenRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('oauth_refresh_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      scopes: data.scopes as IntegrationScope[],
    };
  }

  async markRefreshTokenRotated(id: string): Promise<void> {
    await supabaseAdmin
      .from('oauth_refresh_tokens')
      .update({ rotated_at: new Date().toISOString() })
      .eq('id', id);
  }

  async revokeRefreshTokensByCredential(credentialId: string): Promise<void> {
    await supabaseAdmin
      .from('oauth_refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('credential_id', credentialId)
      .is('revoked_at', null);
  }

  async updateCredentialTokenHash(
    credentialId: string,
    tokenPrefix: string,
    tokenHash: string,
    expiresAt: string | null
  ): Promise<void> {
    const { error } = await supabaseAdmin
      .from('integration_credentials')
      .update({
        token_prefix: tokenPrefix,
        token_hash: tokenHash,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', credentialId);
    if (error) throw error;
  }

  async findIdempotencyKey(
    userId: string,
    method: string,
    path: string,
    key: string
  ): Promise<IdempotencyRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_idempotency_keys')
      .select('*')
      .eq('user_id', userId)
      .eq('method', method)
      .eq('path', path)
      .eq('idempotency_key', key)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async saveIdempotencyKey(
    record: Omit<IdempotencyRecord, 'id' | 'created_at'>
  ): Promise<void> {
    await supabaseAdmin.from('integration_idempotency_keys').upsert(
      {
        user_id: record.user_id,
        credential_id: record.credential_id,
        idempotency_key: record.idempotency_key,
        method: record.method,
        path: record.path,
        request_hash: record.request_hash,
        status_code: record.status_code,
        response_body: record.response_body as Json,
        expires_at: record.expires_at,
      },
      { onConflict: 'user_id,method,path,idempotency_key' }
    );
  }

  async listClasses(userId: string): Promise<ClassRecord[]> {
    const [ownRes, sharedIds, collabSet] = await Promise.all([
      supabaseAdmin
        .from('classes')
        .select('*')
        .eq('user_id', userId)
        .order('name', { ascending: true }),
      this.getSharedClassIds(userId),
      this.getCollaborativeClassSet(),
    ]);
    if (ownRes.error) throw ownRes.error;
    const own = (ownRes.data || []).map((row) =>
      mapClassRow(row, collabSet.has(row.id))
    );
    const missingSharedIds = sharedIds.filter(
      (id) => !own.some((c) => c.id === id)
    );
    if (!missingSharedIds.length) return own;
    const { data: sharedData, error: sharedErr } = await supabaseAdmin
      .from('classes')
      .select('*')
      .in('id', missingSharedIds);
    if (sharedErr) throw sharedErr;
    return [
      ...own,
      ...(sharedData || []).map((row) => mapClassRow(row, true)),
    ];
  }

  async getClassById(userId: string, classId: string): Promise<ClassRecord | null> {
    const classes = await this.listClasses(userId);
    return classes.find((c) => c.id === classId) ?? null;
  }

  async findClassByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<ClassRecord | null> {
    let query = supabaseAdmin
      .from('classes')
      .select('*')
      .eq('user_id', userId)
      .eq('source_provider', sourceProvider)
      .eq('external_id', externalId);
    if (externalAccountId) {
      query = query.eq('external_account_id', externalAccountId);
    } else {
      query = query.is('external_account_id', null);
    }
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data ? mapClassRow(data, false) : null;
  }

  async createClass(
    userId: string,
    input: Partial<ClassRecord> & { name: string }
  ): Promise<ClassRecord> {
    const { data, error } = await supabaseAdmin
      .from('classes')
      .insert({
        user_id: userId,
        name: input.name,
        color: input.color ?? '#3182CE',
        icon: input.icon ?? 'BookOpen01',
        source_provider: input.source_provider ?? 'manual',
        external_id: input.external_id ?? null,
        external_account_id: input.external_account_id ?? null,
        external_url: input.external_url ?? null,
        last_synced_at: input.last_synced_at ?? null,
        external_updated_at: input.external_updated_at ?? null,
        sync_status: input.sync_status ?? 'synced',
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create class');
    return mapClassRow(data, false);
  }

  async updateClass(
    userId: string,
    classId: string,
    patch: Partial<ClassRecord>,
    expectedVersion?: number
  ): Promise<{ record: ClassRecord | null; conflict: boolean }> {
    const existing = await this.getClassById(userId, classId);
    if (!existing || existing.user_id !== userId) {
      return { record: null, conflict: false };
    }
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return { record: existing, conflict: true };
    }
    const dbPatch: Database['public']['Tables']['classes']['Update'] = {};
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.color !== undefined) dbPatch.color = patch.color;
    if (patch.icon !== undefined) dbPatch.icon = patch.icon;
    if (patch.grade !== undefined) dbPatch.grade = patch.grade;
    if (patch.target_grade !== undefined) dbPatch.target_grade = patch.target_grade;
    if (patch.source_provider !== undefined) {
      dbPatch.source_provider = patch.source_provider;
    }
    if (patch.external_id !== undefined) dbPatch.external_id = patch.external_id;
    if (patch.external_account_id !== undefined) {
      dbPatch.external_account_id = patch.external_account_id;
    }
    if (patch.external_url !== undefined) dbPatch.external_url = patch.external_url;
    if (patch.last_synced_at !== undefined) {
      dbPatch.last_synced_at = patch.last_synced_at;
    }

    let query = supabaseAdmin
      .from('classes')
      .update(dbPatch)
      .eq('id', classId)
      .eq('user_id', userId);
    if (expectedVersion !== undefined) {
      query = query.eq('version', expectedVersion);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      const latest = await this.getClassById(userId, classId);
      return { record: latest, conflict: Boolean(latest) };
    }
    return { record: mapClassRow(data, Boolean(existing.is_shared)), conflict: false };
  }

  async deleteClass(userId: string, classId: string): Promise<boolean> {
    const existing = await this.getClassById(userId, classId);
    if (!existing) return false;
    if (existing.user_id !== userId) {
      const { error } = await supabaseAdmin
        .from('classroom_members')
        .delete()
        .eq('class_id', classId)
        .eq('user_id', userId);
      if (error) throw error;
      return true;
    }
    const { error } = await supabaseAdmin
      .from('classes')
      .delete()
      .eq('id', classId)
      .eq('user_id', userId);
    if (error) throw error;
    return true;
  }

  async listAssignments(userId: string): Promise<AssignmentRecord[]> {
    const sharedIds = await this.getSharedClassIds(userId);
    let query = supabaseAdmin.from('homework').select('*');
    if (sharedIds.length > 0) {
      query = query.or(
        `user_id.eq.${userId},class_id.in.(${sharedIds.join(',')})`
      );
    } else {
      query = query.eq('user_id', userId);
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(mapHomeworkRow);
  }

  async getAssignmentById(
    userId: string,
    assignmentId: string
  ): Promise<AssignmentRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('homework')
      .select('*')
      .eq('id', assignmentId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (data.user_id === userId) return mapHomeworkRow(data);
    const sharedIds = await this.getSharedClassIds(userId);
    return sharedIds.includes(data.class_id) ? mapHomeworkRow(data) : null;
  }

  async findAssignmentByExternal(
    userId: string,
    sourceProvider: string,
    externalId: string,
    externalAccountId?: string | null
  ): Promise<AssignmentRecord | null> {
    let query = supabaseAdmin
      .from('homework')
      .select('*')
      .eq('user_id', userId)
      .eq('source_provider', sourceProvider)
      .eq('external_id', externalId);
    if (externalAccountId) {
      query = query.eq('external_account_id', externalAccountId);
    } else {
      query = query.is('external_account_id', null);
    }
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data ? mapHomeworkRow(data) : null;
  }

  async createAssignment(
    userId: string,
    input: Omit<
      AssignmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssignmentRecord> {
    const { data, error } = await supabaseAdmin
      .from('homework')
      .insert({
        user_id: userId,
        class_id: input.class_id,
        title: input.title,
        description: input.description,
        personal_notes: input.personal_notes,
        due_date: input.due_date,
        due_date_only: input.due_date_only,
        due_date_local: input.due_date_local,
        due_time_local: input.due_time_local,
        due_timezone: input.due_timezone,
        priority: input.priority,
        assignment_type: input.assignment_type,
        estimated_minutes: input.estimated_minutes,
        completed: input.completed,
        completed_at: input.completed_at,
        pinned: input.pinned,
        links: input.links as unknown as Database['public']['Tables']['homework']['Insert']['links'],
        subtasks: input.subtasks as unknown as Json,
        source_provider: input.source_provider,
        external_id: input.external_id,
        external_account_id: input.external_account_id,
        external_course_id: input.external_course_id,
        external_url: input.external_url,
        last_synced_at: input.last_synced_at,
        external_updated_at: input.external_updated_at,
        sync_status: input.sync_status,
        external_submission_status: input.external_submission_status,
        user_modified_at:
          actorContext?.actor === 'user' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create assignment');
    return mapHomeworkRow(data);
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
    const existing = await this.getAssignmentById(userId, assignmentId);
    if (!existing) return { record: null, conflict: false };
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: existing, conflict: true };
    }

    const dbPatch: Database['public']['Tables']['homework']['Update'] = {};
    if (patch.class_id !== undefined) dbPatch.class_id = patch.class_id;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.personal_notes !== undefined) {
      dbPatch.personal_notes = patch.personal_notes;
    }
    if (patch.due_date !== undefined) dbPatch.due_date = patch.due_date;
    if (patch.due_date_only !== undefined) {
      dbPatch.due_date_only = patch.due_date_only;
    }
    if (patch.due_date_local !== undefined) {
      dbPatch.due_date_local = patch.due_date_local;
    }
    if (patch.due_time_local !== undefined) {
      dbPatch.due_time_local = patch.due_time_local;
    }
    if (patch.due_timezone !== undefined) dbPatch.due_timezone = patch.due_timezone;
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.assignment_type !== undefined) {
      dbPatch.assignment_type = patch.assignment_type;
    }
    if (patch.estimated_minutes !== undefined) {
      dbPatch.estimated_minutes = patch.estimated_minutes;
    }
    if (patch.completed !== undefined) dbPatch.completed = patch.completed;
    if (patch.completed_at !== undefined) dbPatch.completed_at = patch.completed_at;
    if (patch.pinned !== undefined) dbPatch.pinned = patch.pinned;
    if (patch.links !== undefined) {
      dbPatch.links = patch.links as unknown as Database['public']['Tables']['homework']['Update']['links'];
    }
    if (patch.subtasks !== undefined) {
      dbPatch.subtasks = patch.subtasks as unknown as Json;
    }
    if (patch.external_course_id !== undefined) {
      dbPatch.external_course_id = patch.external_course_id;
    }
    if (patch.external_url !== undefined) dbPatch.external_url = patch.external_url;
    if (patch.external_updated_at !== undefined) {
      dbPatch.external_updated_at = patch.external_updated_at;
    }
    if (patch.last_synced_at !== undefined) {
      dbPatch.last_synced_at = patch.last_synced_at;
    }
    if (patch.sync_status !== undefined) dbPatch.sync_status = patch.sync_status;
    if (patch.external_submission_status !== undefined) {
      dbPatch.external_submission_status = patch.external_submission_status;
    }
    if (options?.actor === 'user') {
      dbPatch.user_modified_at = new Date().toISOString();
    }

    let query = supabaseAdmin
      .from('homework')
      .update(dbPatch)
      .eq('id', assignmentId);
    if (options?.expectedVersion !== undefined) {
      query = query.eq('version', options.expectedVersion);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      const latest = await this.getAssignmentById(userId, assignmentId);
      return { record: latest, conflict: Boolean(latest) };
    }
    return { record: mapHomeworkRow(data), conflict: false };
  }

  async deleteAssignment(
    userId: string,
    assignmentId: string
  ): Promise<boolean> {
    const existing = await this.getAssignmentById(userId, assignmentId);
    if (!existing) return false;
    const { error } = await supabaseAdmin
      .from('homework')
      .delete()
      .eq('id', assignmentId);
    if (error) throw error;
    return true;
  }

  async listAssessments(userId: string): Promise<AssessmentRecord[]> {
    const sharedIds = await this.getSharedClassIds(userId);
    let query = supabaseAdmin.from('tests').select('*');
    if (sharedIds.length > 0) {
      query = query.or(
        `user_id.eq.${userId},class_id.in.(${sharedIds.join(',')})`
      );
    } else {
      query = query.eq('user_id', userId);
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(mapTestRow);
  }

  async getAssessmentById(
    userId: string,
    assessmentId: string
  ): Promise<AssessmentRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('tests')
      .select('*')
      .eq('id', assessmentId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (data.user_id === userId) return mapTestRow(data);
    const sharedIds = await this.getSharedClassIds(userId);
    return sharedIds.includes(data.class_id) ? mapTestRow(data) : null;
  }

  async createAssessment(
    userId: string,
    input: Omit<
      AssessmentRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at' | 'user_modified_at'
    >,
    actorContext?: { actor: 'user' | 'integration'; credentialId?: string | null }
  ): Promise<AssessmentRecord> {
    const { data, error } = await supabaseAdmin
      .from('tests')
      .insert({
        user_id: userId,
        class_id: input.class_id,
        title: input.title,
        description: input.description,
        test_date: input.test_date,
        test_time: input.test_time,
        all_day: input.all_day,
        scheduled_timezone: input.scheduled_timezone,
        test_type: input.test_type,
        topics: input.topics,
        study_materials: serializeStudyMaterials(input.study_materials),
        review_guide_links: serializeStudyMaterials(input.review_guide_links) as unknown as Json,
        preparation_status: input.preparation_status,
        importance: input.importance,
        date_confidence: input.date_confidence,
        status: input.status,
        priority: input.priority,
        location: input.location,
        duration: input.duration,
        notes: input.notes,
        personal_notes: input.personal_notes,
        score: input.score,
        max_score: input.max_score,
        grade: input.grade,
        weight: input.weight,
        completed_at: input.completed_at,
        source_provider: input.source_provider,
        external_id: input.external_id,
        external_account_id: input.external_account_id,
        external_course_id: input.external_course_id,
        external_url: input.external_url,
        last_synced_at: input.last_synced_at,
        external_updated_at: input.external_updated_at,
        sync_status: input.sync_status,
        user_modified_at:
          actorContext?.actor === 'user' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create assessment');
    return mapTestRow(data);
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
    const existing = await this.getAssessmentById(userId, assessmentId);
    if (!existing) return { record: null, conflict: false };
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: existing, conflict: true };
    }

    const dbPatch: Database['public']['Tables']['tests']['Update'] = {};
    if (patch.class_id !== undefined) dbPatch.class_id = patch.class_id;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.test_date !== undefined) dbPatch.test_date = patch.test_date;
    if (patch.test_time !== undefined) dbPatch.test_time = patch.test_time;
    if (patch.all_day !== undefined) dbPatch.all_day = patch.all_day;
    if (patch.scheduled_timezone !== undefined) {
      dbPatch.scheduled_timezone = patch.scheduled_timezone;
    }
    if (patch.test_type !== undefined) dbPatch.test_type = patch.test_type;
    if (patch.topics !== undefined) dbPatch.topics = patch.topics;
    if (patch.study_materials !== undefined) {
      dbPatch.study_materials = serializeStudyMaterials(patch.study_materials);
    }
    if (patch.review_guide_links !== undefined) {
      dbPatch.review_guide_links = serializeStudyMaterials(patch.review_guide_links) as unknown as Json;
    }
    if (patch.preparation_status !== undefined) {
      dbPatch.preparation_status = patch.preparation_status;
    }
    if (patch.importance !== undefined) dbPatch.importance = patch.importance;
    if (patch.date_confidence !== undefined) {
      dbPatch.date_confidence = patch.date_confidence;
    }
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.priority !== undefined) dbPatch.priority = patch.priority;
    if (patch.location !== undefined) dbPatch.location = patch.location;
    if (patch.duration !== undefined) dbPatch.duration = patch.duration;
    if (patch.notes !== undefined) dbPatch.notes = patch.notes;
    if (patch.personal_notes !== undefined) {
      dbPatch.personal_notes = patch.personal_notes;
    }
    if (patch.score !== undefined) dbPatch.score = patch.score;
    if (patch.max_score !== undefined) dbPatch.max_score = patch.max_score;
    if (patch.grade !== undefined) dbPatch.grade = patch.grade;
    if (patch.weight !== undefined) dbPatch.weight = patch.weight;
    if (patch.completed_at !== undefined) dbPatch.completed_at = patch.completed_at;
    if (options?.actor === 'user') {
      dbPatch.user_modified_at = new Date().toISOString();
    }

    let query = supabaseAdmin
      .from('tests')
      .update(dbPatch)
      .eq('id', assessmentId);
    if (options?.expectedVersion !== undefined) {
      query = query.eq('version', options.expectedVersion);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      const latest = await this.getAssessmentById(userId, assessmentId);
      return { record: latest, conflict: Boolean(latest) };
    }
    return { record: mapTestRow(data), conflict: false };
  }

  async deleteAssessment(
    userId: string,
    assessmentId: string
  ): Promise<boolean> {
    const existing = await this.getAssessmentById(userId, assessmentId);
    if (!existing) return false;
    const { error } = await supabaseAdmin
      .from('tests')
      .delete()
      .eq('id', assessmentId);
    if (error) throw error;
    return true;
  }

  async listCalendarEvents(userId: string): Promise<CalendarEventRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .select('*')
      .eq('user_id', userId)
      .order('start_at', { ascending: true });
    if (error) throw error;
    return (data || []).map(mapCalendarEventRow);
  }

  async getCalendarEventById(
    userId: string,
    eventId: string
  ): Promise<CalendarEventRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .select('*')
      .eq('id', eventId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapCalendarEventRow(data) : null;
  }

  async createCalendarEvent(
    userId: string,
    input: Omit<
      CalendarEventRecord,
      'id' | 'user_id' | 'version' | 'created_at' | 'updated_at'
    >
  ): Promise<CalendarEventRecord> {
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .insert({
        user_id: userId,
        class_id: input.class_id,
        title: input.title,
        description: input.description,
        personal_notes: input.personal_notes,
        event_type: input.event_type,
        location: input.location,
        color: input.color,
        all_day: input.all_day,
        start_date: input.start_date,
        end_date: input.end_date,
        start_time: input.start_time,
        end_time: input.end_time,
        start_at: input.start_at,
        end_at: input.end_at,
        timezone: input.timezone,
        source_provider: input.source_provider,
        external_id: input.external_id,
        external_account_id: input.external_account_id,
        external_url: input.external_url,
        last_synced_at: input.last_synced_at,
        external_updated_at: input.external_updated_at,
        sync_status: input.sync_status,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create calendar event');
    return mapCalendarEventRow(data);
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
    const existing = await this.getCalendarEventById(userId, eventId);
    if (!existing) return { record: null, conflict: false };
    if (
      options?.expectedVersion !== undefined &&
      existing.version !== options.expectedVersion
    ) {
      return { record: existing, conflict: true };
    }
    const { id: _id, user_id: _uid, version: _v, ...rest } = patch;
    let query = supabaseAdmin
      .from('calendar_events')
      .update(rest)
      .eq('id', eventId)
      .eq('user_id', userId);
    if (options?.expectedVersion !== undefined) {
      query = query.eq('version', options.expectedVersion);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      const latest = await this.getCalendarEventById(userId, eventId);
      return { record: latest, conflict: Boolean(latest) };
    }
    return { record: mapCalendarEventRow(data), conflict: false };
  }

  async deleteCalendarEvent(userId: string, eventId: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin
      .from('calendar_events')
      .delete()
      .eq('id', eventId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  }

  async listReminderRules(userId: string): Promise<ReminderRuleRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('reminder_rules')
      .select('*')
      .eq('user_id', userId);
    if (error) throw error;
    return (data || []).map((row) => ({
      ...row,
      resource_type: row.resource_type as ReminderRuleRecord['resource_type'],
      delivery_mode: row.delivery_mode as ReminderRuleRecord['delivery_mode'],
    }));
  }

  async getReminderRuleById(
    userId: string,
    ruleId: string
  ): Promise<ReminderRuleRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('reminder_rules')
      .select('*')
      .eq('id', ruleId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      resource_type: data.resource_type as ReminderRuleRecord['resource_type'],
      delivery_mode: data.delivery_mode as ReminderRuleRecord['delivery_mode'],
    };
  }

  async upsertReminderRule(
    userId: string,
    input: Omit<ReminderRuleRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>
  ): Promise<ReminderRuleRecord> {
    const { data, error } = await supabaseAdmin
      .from('reminder_rules')
      .upsert(
        {
          user_id: userId,
          resource_type: input.resource_type,
          resource_id: input.resource_id,
          enabled: input.enabled,
          delivery_mode: input.delivery_mode,
          lead_minutes: input.lead_minutes,
          evening_before_time: input.evening_before_time,
          notes: input.notes,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,resource_type,resource_id' }
      )
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to save reminder rule');
    return {
      ...data,
      resource_type: data.resource_type as ReminderRuleRecord['resource_type'],
      delivery_mode: data.delivery_mode as ReminderRuleRecord['delivery_mode'],
    };
  }

  async updateReminderRule(
    userId: string,
    ruleId: string,
    patch: Partial<ReminderRuleRecord>
  ): Promise<ReminderRuleRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('reminder_rules')
      .update({
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.delivery_mode !== undefined
          ? { delivery_mode: patch.delivery_mode }
          : {}),
        ...(patch.lead_minutes !== undefined
          ? { lead_minutes: patch.lead_minutes }
          : {}),
        ...(patch.evening_before_time !== undefined
          ? { evening_before_time: patch.evening_before_time }
          : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', ruleId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      resource_type: data.resource_type as ReminderRuleRecord['resource_type'],
      delivery_mode: data.delivery_mode as ReminderRuleRecord['delivery_mode'],
    };
  }

  async deleteReminderRule(userId: string, ruleId: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin
      .from('reminder_rules')
      .delete()
      .eq('id', ruleId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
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
    const latestRes = await supabaseAdmin
      .from('integration_change_log')
      .select('seq')
      .eq('user_id', userId)
      .order('seq', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestRes.error) throw latestRes.error;
    const latestSeq = latestRes.data?.seq ?? 0;

    let query = supabaseAdmin
      .from('integration_change_log')
      .select('*')
      .eq('user_id', userId)
      .order('seq', { ascending: true })
      .limit(options.limit);

    if (options.sinceSeq !== undefined) {
      query = query.gt('seq', options.sinceSeq);
    }
    if (options.sinceTimestamp) {
      query = query.gte('occurred_at', options.sinceTimestamp);
    }
    if (options.resourceTypes && options.resourceTypes.length > 0) {
      query = query.in('resource_type', options.resourceTypes);
    }

    const { data, error } = await query;
    if (error) throw error;
    return {
      items: (data || []).map((row) => ({
        seq: row.seq,
        user_id: row.user_id,
        resource_type: row.resource_type as ChangeLogRecord['resource_type'],
        resource_id: row.resource_id,
        operation: row.operation as ChangeLogRecord['operation'],
        resource_version: row.resource_version,
        actor_type: row.actor_type as ChangeLogRecord['actor_type'],
        credential_id: row.credential_id,
        changed_fields: row.changed_fields || [],
        summary: (row.summary || {}) as Record<string, unknown>,
        occurred_at: row.occurred_at,
      })),
      latestSeq,
    };
  }

  async recordActivity(
    entry: Omit<ActivityLogRecord, 'id' | 'created_at' | 'undone_at'>
  ): Promise<ActivityLogRecord> {
    const { data, error } = await supabaseAdmin
      .from('integration_activity_log')
      .insert({
        user_id: entry.user_id,
        credential_id: entry.credential_id,
        integration_name: entry.integration_name,
        channel: entry.channel,
        operation: entry.operation,
        resource_type: entry.resource_type,
        resource_id: entry.resource_id,
        resource_title: entry.resource_title,
        summary: entry.summary,
        reversible: entry.reversible,
        undo_payload: entry.undo_payload as Json,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to record activity');
    return {
      ...data,
      channel: data.channel as ActivityLogRecord['channel'],
      undo_payload: (data.undo_payload as Record<string, unknown> | null) ?? null,
    };
  }

  async listActivity(
    userId: string,
    options?: { credentialId?: string; limit?: number }
  ): Promise<ActivityLogRecord[]> {
    let query = supabaseAdmin
      .from('integration_activity_log')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(options?.limit ?? 50);
    if (options?.credentialId) {
      query = query.eq('credential_id', options.credentialId);
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((row) => ({
      ...row,
      channel: row.channel as ActivityLogRecord['channel'],
      undo_payload: (row.undo_payload as Record<string, unknown> | null) ?? null,
    }));
  }

  async getActivityById(
    userId: string,
    activityId: string
  ): Promise<ActivityLogRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_activity_log')
      .select('*')
      .eq('id', activityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      channel: data.channel as ActivityLogRecord['channel'],
      undo_payload: (data.undo_payload as Record<string, unknown> | null) ?? null,
    };
  }

  async markActivityUndone(userId: string, activityId: string): Promise<void> {
    await supabaseAdmin
      .from('integration_activity_log')
      .update({ undone_at: new Date().toISOString() })
      .eq('id', activityId)
      .eq('user_id', userId);
  }

  async listWebhooks(userId: string): Promise<WebhookRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhooks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
      ...row,
      events: (row.events || []) as WebhookEventType[],
    }));
  }

  async getWebhookById(
    userId: string,
    webhookId: string
  ): Promise<WebhookRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhooks')
      .select('*')
      .eq('id', webhookId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      events: (data.events || []) as WebhookEventType[],
    };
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
    const { data, error } = await supabaseAdmin
      .from('integration_webhooks')
      .insert({
        user_id: userId,
        credential_id: input.credential_id,
        name: input.name,
        url: input.url,
        events: input.events,
        encrypted_secret: input.encrypted_secret,
        secret_prefix: input.secret_prefix,
        enabled: input.enabled,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to create webhook');
    return {
      ...data,
      events: (data.events || []) as WebhookEventType[],
    };
  }

  async updateWebhook(
    userId: string,
    webhookId: string,
    patch: Partial<WebhookRecord>
  ): Promise<WebhookRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhooks')
      .update({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.url !== undefined ? { url: patch.url } : {}),
        ...(patch.events !== undefined ? { events: patch.events } : {}),
        ...(patch.encrypted_secret !== undefined
          ? { encrypted_secret: patch.encrypted_secret }
          : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.failure_count !== undefined
          ? { failure_count: patch.failure_count }
          : {}),
        ...(patch.last_triggered_at !== undefined
          ? { last_triggered_at: patch.last_triggered_at }
          : {}),
        ...(patch.last_status_code !== undefined
          ? { last_status_code: patch.last_status_code }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', webhookId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...data,
      events: (data.events || []) as WebhookEventType[],
    };
  }

  async deleteWebhook(userId: string, webhookId: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhooks')
      .delete()
      .eq('id', webhookId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  }

  async recordWebhookDelivery(
    delivery: Omit<WebhookDeliveryRecord, 'id' | 'delivered_at'>
  ): Promise<WebhookDeliveryRecord> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhook_deliveries')
      .insert({
        webhook_id: delivery.webhook_id,
        user_id: delivery.user_id,
        event_id: delivery.event_id,
        event_type: delivery.event_type,
        attempt: delivery.attempt,
        status: delivery.status,
        response_status: delivery.response_status,
        duration_ms: delivery.duration_ms,
        error_message: delivery.error_message,
      })
      .select('*')
      .single();
    if (error || !data) throw error || new Error('Failed to record delivery');
    return {
      ...data,
      event_type: data.event_type as WebhookEventType,
      status: data.status as WebhookDeliveryRecord['status'],
    };
  }

  async listWebhookDeliveries(
    userId: string,
    webhookId: string,
    limit = 25
  ): Promise<WebhookDeliveryRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('integration_webhook_deliveries')
      .select('*')
      .eq('user_id', userId)
      .eq('webhook_id', webhookId)
      .order('delivered_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []).map((row) => ({
      ...row,
      event_type: row.event_type as WebhookEventType,
      status: row.status as WebhookDeliveryRecord['status'],
    }));
  }
}
