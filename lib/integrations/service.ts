import { createHash, randomUUID } from 'node:crypto';

// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { getClassGradePercentage, getScorePercentage } from '../ai/school-percentages.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { CONSENT_VERSION, SUPPORTED_COUNTRY_CODE, getAgeGroup } from '../legal/eligibility.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { parseStudyMaterials, normalizeStudyMaterialUrl } from '../utils/study-materials.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { schoolYear2026_2027 } from '../../data/schoolEvents.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { IntegrationError, isIntegrationError } from './errors.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { decodeCursor, encodeCursor, parseLimit } from './pagination.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { rateLimitHeaders } from './rate-limit.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { INTEGRATION_PRESETS, INTEGRATION_SCOPES, SCOPE_DEFINITIONS, hasAllScopes, hasAnyScope, hasScope, normalizeScopes, parseScopeString, type IntegrationPresetId, type IntegrationScope } from './scopes.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { DEFAULT_TIMEZONE, addLocalDays, classifyUrgencyBucket, formatAssessmentSchedule, formatAssignmentDeadlines, getMinutesUntilDeadline, localDateTimeToUtc, normalizeDeadlineInput, normalizeTimeZone, todayInTimeZone } from './timezone.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { decryptWebhookSecret, encryptWebhookSecret, generateOAuthToken, generatePersonalAccessToken, generateWebhookSecret, hasWebhookEncryptionKey, hashIpAddress, hashToken, verifyPkceS256, verifyTokenHash } from './tokens.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { WEBHOOK_EVENT_TYPES, deliverSignedWebhook, validateWebhookUrl, type DnsLookupFn, type WebhookEventType } from './webhook-security.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { assignmentStateActionSchema, createAssessmentSchema, createAssignmentSchema, createCalendarEventSchema, createClassSchema, createPatSchema, createWebhookSchema, registerOAuthClientSchema, updateAssessmentGradeSchema, updateAssessmentSchema, updateAssignmentSchema, updateCalendarEventSchema, updateClassGradeSchema, updateClassSchema, updatePreferencesSchema, updateReminderRuleSchema, updateWebhookSchema, upsertExternalAssignmentSchema, upsertReminderRuleSchema } from './schemas.ts';
import type { IntegrationRepository } from './repository';
import type {
  ActivityLogRecord,
  ApiAssessment,
  ApiAssignment,
  ApiCalendarEvent,
  ApiClass,
  AssessmentRecord,
  AssignmentRecord,
  CalendarEventRecord,
  ChangeLogRecord,
  ClassRecord,
  HomeworkLinkItem,
  HomeworkSubtaskItem,
  IntegrationAuthContext,
  IntegrationCredentialRecord,
  OAuthClientRecord,
  PaginatedResponse,
  ReminderRuleRecord,
  StudyMaterialLink,
  UserPreferencesRecord,
  WebhookDeliveryRecord,
  WebhookRecord,
} from './types';
import { ZodError } from 'zod';

const DEFAULT_RATE_LIMIT_PER_MINUTE = 120;
const WRITE_RATE_LIMIT_PER_MINUTE = 60;
const OAUTH_ACCESS_TTL_SECONDS = 3600; // 1 hour
const OAUTH_REFRESH_TTL_DAYS = 30;
const OAUTH_CODE_TTL_SECONDS = 300; // 5 minutes

export interface IntegrationServiceOptions {
  now?: () => Date;
  fetcher?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  skipWebhookDnsResolution?: boolean;
  rateLimitPerMinute?: number;
  writeRateLimitPerMinute?: number;
}

function stableHash(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value ?? null), 'utf8')
    .digest('hex');
}

function parseOrThrow<T>(schema: { parse: (input: unknown) => T }, input: unknown): T {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      const issues = error.issues.map((issue) => ({
        path: issue.path.join('.') || '(root)',
        message: issue.message,
      }));
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: issues[0]?.message || 'Request validation failed.',
        details: { issues },
      });
    }
    throw error;
  }
}

function normalizeNameKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sanitizeHomeworkLinks(
  links: Array<{ id?: string; url: string; title?: string }> | undefined
): HomeworkLinkItem[] {
  if (!links) return [];
  return links.map((link) => ({
    id: link.id || randomUUID(),
    url: normalizeStudyMaterialUrl(link.url),
    ...(link.title ? { title: link.title } : {}),
  }));
}

function sanitizeSubtasks(
  subtasks: Array<{ id?: string; title: string; completed?: boolean }> | undefined
): HomeworkSubtaskItem[] {
  if (!subtasks) return [];
  return subtasks.map((st) => ({
    id: st.id || randomUUID(),
    title: st.title.trim(),
    completed: Boolean(st.completed),
  }));
}

function sanitizeMaterials(
  materials: Array<string | { url: string; title?: string }> | undefined
): StudyMaterialLink[] {
  if (!materials) return [];
  return parseStudyMaterials(materials).map((m: { url: string; title?: string }) => ({
    url: normalizeStudyMaterialUrl(m.url),
    ...(m.title ? { title: m.title } : {}),
  }));
}

function isAssessmentPending(status: string | null | undefined): boolean {
  const s = (status || 'upcoming').toLowerCase();
  return ['upcoming', 'preparing', 'not_started', 'in_progress'].includes(s);
}

export class IntegrationService {
  readonly repo: IntegrationRepository;
  private readonly nowFn: () => Date;
  private readonly fetcher?: typeof fetch;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly skipWebhookDnsResolution: boolean;
  private readonly readLimit: number;
  private readonly writeLimit: number;

  constructor(repo: IntegrationRepository, options: IntegrationServiceOptions = {}) {
    this.repo = repo;
    this.nowFn = options.now ?? (() => new Date());
    this.fetcher = options.fetcher;
    this.dnsLookup = options.dnsLookup;
    this.skipWebhookDnsResolution = options.skipWebhookDnsResolution ?? false;
    this.readLimit = options.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT_PER_MINUTE;
    this.writeLimit = options.writeRateLimitPerMinute ?? WRITE_RATE_LIMIT_PER_MINUTE;
  }

  private now(): Date {
    return this.nowFn();
  }

  // -------------------------------------------------------------------------
  // Eligibility & Authentication
  // -------------------------------------------------------------------------

  async assertAccountEligible(userId: string): Promise<void> {
    const profile = await this.repo.getProfileById(userId);
    if (!profile || !profile.date_of_birth || !profile.country_code) {
      throw new IntegrationError({
        status: 428,
        code: 'eligibility_setup_required',
        message: 'Complete your account eligibility information to continue.',
      });
    }
    const ageGroup = getAgeGroup(profile.date_of_birth);
    if (
      profile.country_code !== SUPPORTED_COUNTRY_CODE ||
      !ageGroup ||
      ageGroup === 'under_13'
    ) {
      throw new IntegrationError({
        status: 403,
        code: 'account_not_eligible',
        message: 'This account is not eligible to use TaskTornado integrations.',
      });
    }
    if (ageGroup === 'minor') {
      const hasConsent = await this.repo.hasApprovedMinorConsent(
        userId,
        CONSENT_VERSION
      );
      if (profile.parental_consent_status !== 'approved' || !hasConsent) {
        throw new IntegrationError({
          status: 403,
          code: 'parental_consent_required',
          message: 'Parent or guardian approval is required.',
        });
      }
    }
  }

  async authenticateBearerToken(
    rawToken: string | null | undefined,
    options: {
      requiredScopes?: IntegrationScope[];
      anyOfScopes?: IntegrationScope[];
      isWrite?: boolean;
      channel?: 'rest' | 'mcp';
      clientIp?: string | null;
      expectedResource?: string | null;
    } = {}
  ): Promise<IntegrationAuthContext> {
    if (!rawToken || !rawToken.trim()) {
      throw new IntegrationError({
        status: 401,
        code: 'unauthorized',
        message: 'Missing Bearer access token.',
      });
    }

    const token = rawToken.trim();
    if (!token.startsWith('tt_pat_') && !token.startsWith('tt_oat_')) {
      throw new IntegrationError({
        status: 401,
        code: 'invalid_token',
        message: 'Malformed TaskTornado access token.',
      });
    }

    const tokenHash = hashToken(token);
    const cred = await this.repo.findCredentialByTokenHash(tokenHash);
    if (!cred) {
      throw new IntegrationError({
        status: 401,
        code: 'invalid_token',
        message: 'Invalid access token.',
      });
    }

    if (cred.revoked_at) {
      throw new IntegrationError({
        status: 401,
        code: 'token_revoked',
        message: 'This integration credential has been revoked.',
      });
    }

    if (cred.expires_at && new Date(cred.expires_at).getTime() <= this.now().getTime()) {
      throw new IntegrationError({
        status: 401,
        code: 'token_expired',
        message: 'This integration credential has expired.',
      });
    }

    if (
      cred.resource_audience &&
      options.expectedResource &&
      cred.resource_audience !== options.expectedResource
    ) {
      throw new IntegrationError({
        status: 403,
        code: 'forbidden',
        message: 'Access token audience does not match this resource.',
      });
    }

    await this.assertAccountEligible(cred.user_id);

    const limit = options.isWrite ? this.writeLimit : this.readLimit;
    const bucket = `int:${cred.id}:${options.isWrite ? 'w' : 'r'}`;
    const rl = await this.repo.rateLimiter.consume(bucket, limit, 60);
    const rlHeaders = rateLimitHeaders(rl);
    if (!rl.allowed) {
      throw new IntegrationError({
        status: 429,
        code: 'rate_limited',
        message: 'Rate limit exceeded. Retry after the indicated window.',
        headers: rlHeaders,
      });
    }

    if (options.requiredScopes?.length) {
      const missing = options.requiredScopes.filter(
        (scope) => !hasScope(cred.scopes, scope)
      );
      if (missing.length > 0) {
        throw new IntegrationError({
          status: 403,
          code: 'insufficient_scope',
          message: `Missing required scope(s): ${missing.join(', ')}`,
          requiredScopes: missing,
          headers: rlHeaders,
        });
      }
    }

    if (
      options.anyOfScopes?.length &&
      !hasAnyScope(cred.scopes, options.anyOfScopes)
    ) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: `Requires at least one of: ${options.anyOfScopes.join(', ')}`,
        requiredScopes: options.anyOfScopes,
        headers: rlHeaders,
      });
    }

    await this.repo.touchCredentialUsage(cred.id, hashIpAddress(options.clientIp));

    return {
      userId: cred.user_id,
      credentialId: cred.id,
      integrationName: cred.name,
      credentialType: cred.credential_type,
      scopes: cred.scopes,
      channel: options.channel ?? 'rest',
      oauthClientId: cred.oauth_client_id,
      rateLimitHeaders: rlHeaders,
    };
  }

  requireScopes(auth: IntegrationAuthContext, scopes: IntegrationScope[]): void {
    if (auth.credentialType === 'session') return;
    const missing = scopes.filter((scope) => !hasScope(auth.scopes, scope));
    if (missing.length > 0) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: `Missing required scope(s): ${missing.join(', ')}`,
        requiredScopes: missing,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Idempotency helper
  // -------------------------------------------------------------------------

  async executeIdempotent<T>(
    auth: IntegrationAuthContext,
    method: string,
    path: string,
    idempotencyKey: string | null | undefined,
    payload: unknown,
    statusOnSuccess: number,
    executor: () => Promise<{ status?: number; body: T }>
  ): Promise<{ status: number; body: T; replayed: boolean }> {
    const cleanKey = idempotencyKey?.trim();
    if (!cleanKey) {
      const res = await executor();
      return {
        status: res.status ?? statusOnSuccess,
        body: res.body,
        replayed: false,
      };
    }

    if (cleanKey.length > 128) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Idempotency-Key must be 128 characters or fewer.',
      });
    }

    const reqHash = stableHash(payload);
    const existing = await this.repo.findIdempotencyKey(
      auth.userId,
      method.toUpperCase(),
      path,
      cleanKey
    );

    if (existing) {
      if (existing.request_hash !== reqHash) {
        throw new IntegrationError({
          status: 409,
          code: 'idempotency_key_mismatch',
          message:
            'Idempotency-Key was already used with a different request payload.',
        });
      }
      return {
        status: existing.status_code,
        body: existing.response_body as T,
        replayed: true,
      };
    }

    const res = await executor();
    const finalStatus = res.status ?? statusOnSuccess;
    await this.repo.saveIdempotencyKey({
      user_id: auth.userId,
      credential_id: auth.credentialType === 'session' ? null : auth.credentialId,
      idempotency_key: cleanKey,
      method: method.toUpperCase(),
      path,
      request_hash: reqHash,
      status_code: finalStatus,
      response_body: res.body,
      expires_at: new Date(this.now().getTime() + 24 * 3600_000).toISOString(),
    });

    return { status: finalStatus, body: res.body, replayed: false };
  }

  // -------------------------------------------------------------------------
  // Formatters & Sanitization
  // -------------------------------------------------------------------------

  private formatClass(cls: ClassRecord, includeGrades: boolean): ApiClass {
    const out: ApiClass = {
      id: cls.id,
      name: cls.name,
      color: cls.color,
      icon: cls.icon,
      is_shared: Boolean(cls.is_shared),
      source_provider: cls.source_provider || 'manual',
      external_id: cls.external_id,
      external_account_id: cls.external_account_id,
      external_url: cls.external_url,
      last_synced_at: cls.last_synced_at,
      external_updated_at: cls.external_updated_at,
      sync_status: cls.sync_status || 'synced',
      version: cls.version,
      created_at: cls.created_at,
      updated_at: cls.updated_at,
    };

    if (includeGrades && !cls.is_shared) {
      out.grade = cls.grade ?? null;
      out.target_grade = cls.target_grade ?? null;
      out.grade_percentage = getClassGradePercentage(cls.grade, cls.grade_data);
    }

    return out;
  }

  private formatAssignment(
    hw: AssignmentRecord,
    classNames: Map<string, string>,
    userTimeZone: string
  ): ApiAssignment {
    const deadline = formatAssignmentDeadlines(hw, userTimeZone);
    const minutesRemaining = getMinutesUntilDeadline(
      deadline.effective_due_at,
      this.now()
    );
    return {
      id: hw.id,
      class_id: hw.class_id,
      class_name: classNames.get(hw.class_id) ?? null,
      title: hw.title,
      description: hw.description,
      personal_notes: hw.personal_notes,
      priority: hw.priority || 'medium',
      assignment_type: hw.assignment_type || 'homework',
      estimated_minutes: hw.estimated_minutes,
      completed: Boolean(hw.completed),
      completed_at: hw.completed_at,
      pinned: Boolean(hw.pinned),
      due_date_only: deadline.due_date_only,
      due_date: deadline.due_date_local,
      due_time: deadline.due_time_local,
      due_timezone: deadline.due_timezone,
      due_at: deadline.due_at,
      due_at_local: deadline.due_at_local,
      effective_due_at: deadline.effective_due_at,
      minutes_until_due: minutesRemaining,
      urgency_bucket: classifyUrgencyBucket(minutesRemaining),
      links: hw.links || [],
      subtasks: hw.subtasks || [],
      source_provider: hw.source_provider || 'manual',
      external_id: hw.external_id,
      external_account_id: hw.external_account_id,
      external_course_id: hw.external_course_id,
      external_url: hw.external_url,
      last_synced_at: hw.last_synced_at,
      external_updated_at: hw.external_updated_at,
      sync_status: hw.sync_status || 'synced',
      external_submission_status: hw.external_submission_status || 'unknown',
      user_modified_at: hw.user_modified_at,
      version: hw.version,
      created_at: hw.created_at,
      updated_at: hw.updated_at,
    };
  }

  private formatAssessment(
    test: AssessmentRecord,
    classNames: Map<string, string>,
    userTimeZone: string,
    includeGrades: boolean,
    viewerUserId: string
  ): ApiAssessment {
    const schedule = formatAssessmentSchedule(test, userTimeZone);
    const out: ApiAssessment = {
      id: test.id,
      kind: 'assessment',
      class_id: test.class_id,
      class_name: classNames.get(test.class_id) ?? null,
      title: test.title,
      description: test.description,
      assessment_type: test.test_type || 'exam',
      all_day: schedule.all_day,
      scheduled_date: schedule.scheduled_date,
      scheduled_time: schedule.scheduled_time,
      scheduled_timezone: schedule.scheduled_timezone,
      scheduled_at: schedule.scheduled_at,
      scheduled_at_local: schedule.scheduled_at_local,
      duration_minutes: test.duration,
      location: test.location,
      topics: test.topics || [],
      study_materials: test.study_materials || [],
      review_guide_links: test.review_guide_links || [],
      preparation_status: test.preparation_status || 'not_started',
      importance: test.importance || 'medium',
      date_confidence: test.date_confidence || 'confirmed',
      status: test.status || 'upcoming',
      priority: test.priority || 'medium',
      notes: test.notes,
      personal_notes: test.personal_notes,
      completed_at: test.completed_at,
      source_provider: test.source_provider || 'manual',
      external_id: test.external_id,
      external_account_id: test.external_account_id,
      external_course_id: test.external_course_id,
      external_url: test.external_url,
      last_synced_at: test.last_synced_at,
      external_updated_at: test.external_updated_at,
      sync_status: test.sync_status || 'synced',
      user_modified_at: test.user_modified_at,
      version: test.version,
      created_at: test.created_at,
      updated_at: test.updated_at,
    };

    if (includeGrades && test.user_id === viewerUserId) {
      out.score = test.score;
      out.max_score = test.max_score;
      out.grade = test.grade;
      out.weight = test.weight;
      out.score_percentage = getScorePercentage(test.score, test.max_score);
    }

    return out;
  }

  private formatCalendarEvent(
    ev: CalendarEventRecord,
    classNames: Map<string, string>
  ): ApiCalendarEvent {
    return {
      id: ev.id,
      class_id: ev.class_id,
      class_name: ev.class_id ? (classNames.get(ev.class_id) ?? null) : null,
      title: ev.title,
      description: ev.description,
      personal_notes: ev.personal_notes,
      event_type: ev.event_type,
      location: ev.location,
      color: ev.color,
      all_day: ev.all_day,
      start_date: ev.start_date,
      end_date: ev.end_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
      start_at: ev.start_at,
      end_at: ev.end_at,
      timezone: ev.timezone,
      source_provider: ev.source_provider,
      external_id: ev.external_id,
      external_account_id: ev.external_account_id,
      external_url: ev.external_url,
      last_synced_at: ev.last_synced_at,
      external_updated_at: ev.external_updated_at,
      sync_status: ev.sync_status,
      version: ev.version,
      created_at: ev.created_at,
      updated_at: ev.updated_at,
    };
  }

  private async logAndDispatchEvent(
    auth: IntegrationAuthContext,
    options: {
      operation: string;
      resourceType: string;
      resourceId: string | null;
      resourceTitle: string | null;
      summary: string;
      reversible?: boolean;
      undoPayload?: Record<string, unknown> | null;
      webhookEvent?: WebhookEventType;
      webhookPayload?: Record<string, unknown>;
    }
  ): Promise<void> {
    if (auth.credentialType !== 'session' || auth.channel === 'ui') {
      await this.repo.recordActivity({
        user_id: auth.userId,
        credential_id:
          auth.credentialType === 'session' ? null : auth.credentialId,
        integration_name: auth.integrationName,
        channel: auth.channel,
        operation: options.operation,
        resource_type: options.resourceType,
        resource_id: options.resourceId,
        resource_title: options.resourceTitle,
        summary: options.summary,
        reversible: Boolean(options.reversible),
        undo_payload: options.undoPayload ?? null,
      });
    }

    if (options.webhookEvent && options.webhookPayload) {
      await this.dispatchWebhooks(
        auth.userId,
        options.webhookEvent,
        options.webhookPayload
      );
    }
  }

  private async dispatchWebhooks(
    userId: string,
    eventType: WebhookEventType,
    payload: Record<string, unknown>
  ): Promise<void> {
    const webhooks = await this.repo.listWebhooks(userId);
    const matching = webhooks.filter(
      (wh) => wh.enabled && wh.events.includes(eventType)
    );
    if (!matching.length) return;

    const eventId = randomUUID();
    for (const wh of matching) {
      try {
        const secret = decryptWebhookSecret(
          wh.encrypted_secret,
          `${userId}:${wh.id}`
        );
        const attempts = await deliverSignedWebhook({
          url: wh.url,
          secret,
          eventId,
          eventType,
          payload,
          fetcher: this.fetcher,
          lookup: this.dnsLookup,
          skipDnsResolution: this.skipWebhookDnsResolution,
          maxAttempts: 3,
          timeoutMs: 4000,
        });
        const finalAttempt = attempts[attempts.length - 1];
        for (const attempt of attempts) {
          await this.repo.recordWebhookDelivery({
            webhook_id: wh.id,
            user_id: userId,
            event_id: eventId,
            event_type: eventType,
            attempt: attempt.attempt,
            status: attempt.status,
            response_status: attempt.response_status,
            duration_ms: attempt.duration_ms,
            error_message: attempt.error_message,
          });
        }
        await this.repo.updateWebhook(userId, wh.id, {
          last_triggered_at: this.now().toISOString(),
          last_status_code: finalAttempt?.response_status ?? null,
          failure_count:
            finalAttempt?.status === 'delivered' ? 0 : wh.failure_count + 1,
        });
      } catch (err) {
        await this.repo.recordWebhookDelivery({
          webhook_id: wh.id,
          user_id: userId,
          event_id: eventId,
          event_type: eventType,
          attempt: 1,
          status: 'failed',
          response_status: null,
          duration_ms: 0,
          error_message:
            err instanceof Error
              ? err.message.slice(0, 200)
              : 'Webhook dispatch error',
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Account, Capabilities, Preferences & Consolidated Overview
  // -------------------------------------------------------------------------

  async getMe(auth: IntegrationAuthContext) {
    this.requireScopes(auth, ['profile:read']);
    const [profile, prefs] = await Promise.all([
      this.repo.getProfileById(auth.userId),
      this.repo.getPreferences(auth.userId),
    ]);
    if (!profile) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Account profile not found.',
      });
    }
    return {
      user: {
        id: profile.id,
        full_name: profile.full_name,
        account_type: profile.account_type,
        timezone: prefs.timezone,
        country_code: profile.country_code,
        age_group: profile.age_group,
      },
      credential: {
        id: auth.credentialId,
        name: auth.integrationName,
        type: auth.credentialType,
        scopes: auth.scopes,
      },
    };
  }

  async getCapabilities(auth?: IntegrationAuthContext) {
    const publicCapabilities = {
      api_version: 'v1',
      service: 'TaskTornado Autonomous Agent API',
      auth_methods: ['personal_access_token', 'oauth2_pkce'],
      endpoints: {
        rest_base: '/api/v1',
        openapi_spec: '/api/v1/openapi.json',
        mcp_endpoint: '/api/mcp',
        oauth_protected_resource: '/.well-known/oauth-protected-resource',
        oauth_authorization_server: '/.well-known/oauth-authorization-server',
        oauth_register: '/api/oauth/register',
        oauth_authorize: '/oauth/authorize',
        oauth_token: '/api/oauth/token',
        oauth_revoke: '/api/oauth/revoke',
      },
      scopes: Object.values(SCOPE_DEFINITIONS),
      presets: Object.values(INTEGRATION_PRESETS),
      features: {
        external_upsert: true,
        idempotency_keys: true,
        optimistic_concurrency: true,
        incremental_changes_cursor: true,
        cursor_pagination: true,
        timezone_iana: true,
        dst_safe_deadlines: true,
        first_class_assessments: true,
        separate_external_submission_status: true,
        webhooks_hmac_sha256: true,
        mcp_streamable_http: true,
      },
      webhook_events: [...WEBHOOK_EVENT_TYPES],
      default_timezone: DEFAULT_TIMEZONE,
    };

    if (!auth) return publicCapabilities;
    const prefs = await this.repo.getPreferences(auth.userId);
    return {
      ...publicCapabilities,
      authorized: {
        credential_id: auth.credentialId,
        integration_name: auth.integrationName,
        granted_scopes: auth.scopes,
        user_timezone: prefs.timezone,
        can_read_grades: hasScope(auth.scopes, 'grades:read'),
        can_write_grades: hasScope(auth.scopes, 'grades:write'),
        can_delete_assignments: hasScope(auth.scopes, 'assignments:delete'),
        can_delete_assessments: hasScope(auth.scopes, 'assessments:delete'),
      },
    };
  }

  async getPreferences(auth: IntegrationAuthContext) {
    if (
      auth.credentialType !== 'session' &&
      !hasAnyScope(auth.scopes, ['profile:read', 'reminders:read'])
    ) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: 'Requires profile:read or reminders:read scope.',
        requiredScopes: ['profile:read', 'reminders:read'],
      });
    }
    return this.repo.getPreferences(auth.userId);
  }

  async updatePreferences(auth: IntegrationAuthContext, input: unknown) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['reminders:write']);
    }
    const parsed = parseOrThrow(updatePreferencesSchema, input);
    const updated = await this.repo.upsertPreferences(auth.userId, parsed as Partial<UserPreferencesRecord>);
    await this.logAndDispatchEvent(auth, {
      operation: 'preferences.updated',
      resourceType: 'preferences',
      resourceId: auth.userId,
      resourceTitle: 'Academic & reminder preferences',
      summary: `${auth.integrationName} updated preferences (${updated.timezone}).`,
    });
    return updated;
  }

  async getOverview(
    auth: IntegrationAuthContext,
    options: { daysAhead?: number; includeCompleted?: boolean } = {}
  ) {
    const canReadClasses = hasScope(auth.scopes, 'classes:read');
    const canReadAssignments = hasScope(auth.scopes, 'assignments:read');
    const canReadAssessments = hasScope(auth.scopes, 'assessments:read');
    const canReadCalendar = hasScope(auth.scopes, 'calendar:read');
    const canReadGrades = hasScope(auth.scopes, 'grades:read');

    if (
      !canReadClasses &&
      !canReadAssignments &&
      !canReadAssessments &&
      !canReadCalendar
    ) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message:
          'Requires at least one read scope (classes:read, assignments:read, assessments:read, or calendar:read).',
        requiredScopes: ['assignments:read'],
      });
    }

    const daysAhead = Math.min(90, Math.max(1, options.daysAhead ?? 14));
    const prefs = await this.repo.getPreferences(auth.userId);
    const tz = normalizeTimeZone(prefs.timezone);
    const now = this.now();
    const todayLocal = todayInTimeZone(tz, now);
    const tomorrowLocal = addLocalDays(todayLocal, 1);
    const horizonLocal = addLocalDays(todayLocal, daysAhead);

    const [classes, rawAssignments, rawAssessments, rawEvents, changes] =
      await Promise.all([
        this.repo.listClasses(auth.userId),
        canReadAssignments ? this.repo.listAssignments(auth.userId) : Promise.resolve([]),
        canReadAssessments ? this.repo.listAssessments(auth.userId) : Promise.resolve([]),
        canReadCalendar ? this.repo.listCalendarEvents(auth.userId) : Promise.resolve([]),
        this.repo.listChanges(auth.userId, { limit: 1 }),
      ]);

    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    const formattedAssignments = rawAssignments
      .map((hw) => this.formatAssignment(hw, classNames, tz))
      .sort((a, b) => a.effective_due_at.localeCompare(b.effective_due_at));

    const incompleteAssignments = formattedAssignments.filter((a) => !a.completed);
    const upcomingDeadlines = incompleteAssignments.filter(
      (a) => a.due_date <= horizonLocal
    );

    const escalationBuckets = {
      overdue: incompleteAssignments.filter((a) => a.minutes_until_due < 0),
      within_1_hour: incompleteAssignments.filter(
        (a) => a.minutes_until_due >= 0 && a.minutes_until_due <= 60
      ),
      within_3_hours: incompleteAssignments.filter(
        (a) => a.minutes_until_due >= 0 && a.minutes_until_due <= 180
      ),
      within_12_hours: incompleteAssignments.filter(
        (a) => a.minutes_until_due >= 0 && a.minutes_until_due <= 720
      ),
      within_24_hours: incompleteAssignments.filter(
        (a) => a.minutes_until_due >= 0 && a.minutes_until_due <= 1440
      ),
      within_72_hours: incompleteAssignments.filter(
        (a) => a.minutes_until_due >= 0 && a.minutes_until_due <= 4320
      ),
    };

    const formattedAssessments = rawAssessments
      .map((t) =>
        this.formatAssessment(t, classNames, tz, canReadGrades, auth.userId)
      )
      .filter((t) => isAssessmentPending(t.status))
      .filter((t) => t.scheduled_date >= todayLocal && t.scheduled_date <= horizonLocal)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));

    const tomorrowAssessments = formattedAssessments.filter(
      (t) => t.scheduled_date === tomorrowLocal
    );

    const calendarEvents = rawEvents
      .map((ev) => this.formatCalendarEvent(ev, classNames))
      .filter((ev) => ev.start_date >= todayLocal && ev.start_date <= horizonLocal)
      .sort((a, b) => a.start_at.localeCompare(b.start_at));

    return {
      generated_at: now.toISOString(),
      timezone: tz,
      local_today: todayLocal,
      local_tomorrow: tomorrowLocal,
      sync_cursor: String(changes.latestSeq),
      counts: {
        classes: classes.length,
        incomplete_assignments: incompleteAssignments.length,
        overdue_assignments: escalationBuckets.overdue.length,
        upcoming_deadlines: upcomingDeadlines.length,
        upcoming_assessments: formattedAssessments.length,
        tomorrow_assessments: tomorrowAssessments.length,
        upcoming_calendar_events: calendarEvents.length,
      },
      classes: canReadClasses
        ? classes.map((c) => this.formatClass(c, canReadGrades))
        : [],
      incomplete_assignments: incompleteAssignments,
      upcoming_deadlines: upcomingDeadlines,
      escalation_buckets: escalationBuckets,
      upcoming_assessments: formattedAssessments,
      tomorrow_assessments: tomorrowAssessments,
      calendar_events: calendarEvents,
      ...(options.includeCompleted
        ? {
            completed_assignments: formattedAssignments
              .filter((a) => a.completed)
              .slice(0, 25),
          }
        : {}),
    };
  }

  // -------------------------------------------------------------------------
  // Classes
  // -------------------------------------------------------------------------

  async listClasses(
    auth: IntegrationAuthContext,
    query: { cursor?: string | null; limit?: string | number | null } = {}
  ): Promise<PaginatedResponse<ApiClass>> {
    this.requireScopes(auth, ['classes:read']);
    const limit = parseLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const includeGrades = hasScope(auth.scopes, 'grades:read');

    let rows = (await this.repo.listClasses(auth.userId)).map((cls) =>
      this.formatClass(cls, includeGrades)
    );
    rows = rows.sort((a, b) =>
      a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    );
    const totalCount = rows.length;
    if (cursor) {
      rows = rows.filter(
        (r) =>
          r.name > cursor.sortKey ||
          (r.name === cursor.sortKey && r.id > cursor.id)
      );
    }
    const page = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    const last = page[page.length - 1];
    return {
      items: page,
      pagination: {
        limit,
        has_more: hasMore,
        next_cursor:
          hasMore && last
            ? encodeCursor({ sortKey: last.name, id: last.id })
            : null,
        total_count: totalCount,
      },
    };
  }

  async getClass(auth: IntegrationAuthContext, classId: string): Promise<ApiClass> {
    this.requireScopes(auth, ['classes:read']);
    const cls = await this.repo.getClassById(auth.userId, classId);
    if (!cls) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class not found.',
      });
    }
    return this.formatClass(cls, hasScope(auth.scopes, 'grades:read'));
  }

  async createClass(
    auth: IntegrationAuthContext,
    input: unknown
  ): Promise<ApiClass> {
    this.requireScopes(auth, ['classes:write']);
    const parsed = parseOrThrow(createClassSchema, input);
    if (parsed.external_id && parsed.source_provider) {
      const existing = await this.repo.findClassByExternal(
        auth.userId,
        parsed.source_provider,
        parsed.external_id,
        parsed.external_account_id
      );
      if (existing) {
        return this.formatClass(existing, hasScope(auth.scopes, 'grades:read'));
      }
    }

    const created = await this.repo.createClass(auth.userId, {
      name: parsed.name,
      color: parsed.color ?? '#3182CE',
      icon: parsed.icon ?? 'BookOpen01',
      source_provider: parsed.source_provider ?? 'manual',
      external_id: parsed.external_id ?? null,
      external_account_id: parsed.external_account_id ?? null,
      external_url: parsed.external_url ?? null,
      last_synced_at: parsed.external_id ? this.now().toISOString() : null,
      sync_status: 'synced',
    });

    await this.logAndDispatchEvent(auth, {
      operation: 'class.created',
      resourceType: 'class',
      resourceId: created.id,
      resourceTitle: created.name,
      summary: `${auth.integrationName} added class "${created.name}".`,
      reversible: true,
      undoPayload: { action: 'delete_class', class_id: created.id },
      webhookEvent: 'class.created',
      webhookPayload: { id: created.id, name: created.name },
    });

    return this.formatClass(created, hasScope(auth.scopes, 'grades:read'));
  }

  async updateClass(
    auth: IntegrationAuthContext,
    classId: string,
    input: unknown,
    ifMatchVersion?: number
  ): Promise<ApiClass> {
    this.requireScopes(auth, ['classes:write']);
    const parsed = parseOrThrow(updateClassSchema, input);
    const expectedVersion = ifMatchVersion ?? parsed.expected_version;

    const existing = await this.repo.getClassById(auth.userId, classId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class not found.',
      });
    }

    const { expected_version: _ignored, ...patch } = parsed;
    const { record, conflict } = await this.repo.updateClass(
      auth.userId,
      classId,
      patch,
      expectedVersion
    );
    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Class was modified since your last read.',
        details: {
          current_version: record.version,
          current_resource: this.formatClass(
            record,
            hasScope(auth.scopes, 'grades:read')
          ),
        },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class not found or cannot be modified.',
      });
    }

    await this.logAndDispatchEvent(auth, {
      operation: 'class.updated',
      resourceType: 'class',
      resourceId: record.id,
      resourceTitle: record.name,
      summary: `${auth.integrationName} updated class "${record.name}".`,
      reversible: true,
      undoPayload: {
        action: 'restore_class',
        class_id: record.id,
        previous: {
          name: existing.name,
          color: existing.color,
          icon: existing.icon,
        },
      },
      webhookEvent: 'class.updated',
      webhookPayload: { id: record.id, name: record.name, version: record.version },
    });

    return this.formatClass(record, hasScope(auth.scopes, 'grades:read'));
  }

  async deleteClass(auth: IntegrationAuthContext, classId: string): Promise<{ deleted: true; id: string }> {
    this.requireScopes(auth, ['classes:delete']);
    const existing = await this.repo.getClassById(auth.userId, classId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class not found.',
      });
    }
    const ok = await this.repo.deleteClass(auth.userId, classId);
    if (!ok) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class could not be deleted.',
      });
    }
    await this.logAndDispatchEvent(auth, {
      operation: 'class.deleted',
      resourceType: 'class',
      resourceId: classId,
      resourceTitle: existing.name,
      summary: `${auth.integrationName} deleted class "${existing.name}".`,
      webhookEvent: 'class.deleted',
      webhookPayload: { id: classId, name: existing.name },
    });
    return { deleted: true, id: classId };
  }

  // -------------------------------------------------------------------------
  // Assignments
  // -------------------------------------------------------------------------

  async listAssignments(
    auth: IntegrationAuthContext,
    query: {
      class_id?: string | null;
      completed?: string | boolean | null;
      priority?: string | null;
      assignment_type?: string | null;
      source?: string | null;
      due_after?: string | null;
      due_before?: string | null;
      updated_since?: string | null;
      due_within_minutes?: string | number | null;
      include_overdue?: string | boolean | null;
      search?: string | null;
      cursor?: string | null;
      limit?: string | number | null;
    } = {}
  ): Promise<PaginatedResponse<ApiAssignment>> {
    this.requireScopes(auth, ['assignments:read']);
    const limit = parseLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const prefs = await this.repo.getPreferences(auth.userId);
    const tz = normalizeTimeZone(prefs.timezone);
    const [classes, rows] = await Promise.all([
      this.repo.listClasses(auth.userId),
      this.repo.listAssignments(auth.userId),
    ]);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    let items = rows.map((hw) => this.formatAssignment(hw, classNames, tz));

    if (query.class_id) {
      items = items.filter((i) => i.class_id === query.class_id);
    }
    if (query.completed !== undefined && query.completed !== null && query.completed !== '') {
      const wantCompleted =
        typeof query.completed === 'boolean'
          ? query.completed
          : query.completed === 'true';
      items = items.filter((i) => i.completed === wantCompleted);
    }
    if (query.priority) {
      items = items.filter((i) => i.priority === query.priority);
    }
    if (query.assignment_type) {
      items = items.filter((i) => i.assignment_type === query.assignment_type);
    }
    if (query.source) {
      items = items.filter((i) => i.source_provider === query.source);
    }
    if (query.due_after) {
      const afterDay = query.due_after.slice(0, 10);
      items = items.filter((i) => i.due_date >= afterDay);
    }
    if (query.due_before) {
      const beforeDay = query.due_before.slice(0, 10);
      items = items.filter((i) => i.due_date <= beforeDay);
    }
    if (query.updated_since) {
      const sinceIso = query.updated_since;
      items = items.filter((i) => (i.updated_at || i.created_at) >= sinceIso);
    }
    if (
      query.due_within_minutes !== undefined &&
      query.due_within_minutes !== null &&
      query.due_within_minutes !== ''
    ) {
      const maxMin = Number(query.due_within_minutes);
      if (!Number.isFinite(maxMin) || maxMin < 0) {
        throw new IntegrationError({
          status: 400,
          code: 'validation_error',
          message: 'due_within_minutes must be a non-negative number.',
        });
      }
      const includeOverdue =
        query.include_overdue === true || query.include_overdue === 'true';
      items = items.filter((i) =>
        includeOverdue
          ? i.minutes_until_due <= maxMin
          : i.minutes_until_due >= 0 && i.minutes_until_due <= maxMin
      );
    }
    if (query.search) {
      const needle = normalizeNameKey(query.search);
      if (needle) {
        items = items.filter(
          (i) =>
            normalizeNameKey(i.title).includes(needle) ||
            normalizeNameKey(i.description || '').includes(needle)
        );
      }
    }

    items.sort(
      (a, b) =>
        a.effective_due_at.localeCompare(b.effective_due_at) ||
        a.id.localeCompare(b.id)
    );
    const totalCount = items.length;
    if (cursor) {
      items = items.filter(
        (i) =>
          i.effective_due_at > cursor.sortKey ||
          (i.effective_due_at === cursor.sortKey && i.id > cursor.id)
      );
    }
    const page = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = page[page.length - 1];
    return {
      items: page,
      pagination: {
        limit,
        has_more: hasMore,
        next_cursor:
          hasMore && last
            ? encodeCursor({ sortKey: last.effective_due_at, id: last.id })
            : null,
        total_count: totalCount,
      },
    };
  }

  async getAssignment(
    auth: IntegrationAuthContext,
    assignmentId: string
  ): Promise<ApiAssignment> {
    this.requireScopes(auth, ['assignments:read']);
    const [prefs, classes, hw] = await Promise.all([
      this.repo.getPreferences(auth.userId),
      this.repo.listClasses(auth.userId),
      this.repo.getAssignmentById(auth.userId, assignmentId),
    ]);
    if (!hw) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assignment not found.',
      });
    }
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    return this.formatAssignment(hw, classNames, prefs.timezone);
  }

  async createAssignment(
    auth: IntegrationAuthContext,
    input: unknown
  ): Promise<ApiAssignment> {
    this.requireScopes(auth, ['assignments:write']);
    const parsed = parseOrThrow(createAssignmentSchema, input);

    const cls = await this.repo.getClassById(auth.userId, parsed.class_id);
    if (!cls) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'The specified class_id was not found on this account.',
      });
    }

    if (parsed.external_id && parsed.source_provider && parsed.source_provider !== 'manual') {
      const existing = await this.repo.findAssignmentByExternal(
        auth.userId,
        parsed.source_provider,
        parsed.external_id,
        parsed.external_account_id
      );
      if (existing) {
        throw new IntegrationError({
          status: 409,
          code: 'version_conflict',
          message:
            'An assignment with this external source identifier already exists. Use POST /api/v1/assignments/upsert for idempotent synchronization.',
          details: { existing_id: existing.id },
        });
      }
    }

    const prefs = await this.repo.getPreferences(auth.userId);
    let normalizedDeadline;
    try {
      normalizedDeadline = normalizeDeadlineInput(
        {
          due_date: parsed.due_date,
          due_time: parsed.due_time,
          due_at: parsed.due_at,
          due_timezone: parsed.due_timezone,
          due_date_only: parsed.due_date_only,
        },
        prefs.timezone
      );
    } catch (err) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: err instanceof Error ? err.message : 'Invalid deadline format.',
      });
    }

    const nowIso = this.now().toISOString();
    const created = await this.repo.createAssignment(
      auth.userId,
      {
        class_id: parsed.class_id,
        title: parsed.title,
        description: parsed.description ?? null,
        personal_notes: parsed.personal_notes ?? null,
        due_date: normalizedDeadline.due_date_iso,
        due_date_only: normalizedDeadline.due_date_only,
        due_date_local: normalizedDeadline.due_date_local,
        due_time_local: normalizedDeadline.due_time_local,
        due_timezone: normalizedDeadline.due_timezone,
        priority: parsed.priority,
        assignment_type: parsed.assignment_type,
        estimated_minutes: parsed.estimated_minutes ?? null,
        completed: parsed.completed,
        completed_at: parsed.completed ? nowIso : null,
        pinned: parsed.pinned,
        links: sanitizeHomeworkLinks(parsed.links),
        subtasks: sanitizeSubtasks(parsed.subtasks),
        source_provider: parsed.source_provider,
        external_id: parsed.external_id ?? null,
        external_account_id: parsed.external_account_id ?? null,
        external_course_id: parsed.external_course_id ?? null,
        external_url: parsed.external_url ?? null,
        last_synced_at: parsed.external_id ? nowIso : null,
        external_updated_at: parsed.external_updated_at ?? null,
        sync_status: 'synced',
        external_submission_status: parsed.external_submission_status ?? 'unknown',
      },
      {
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId:
          auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    const formatted = this.formatAssignment(
      created,
      new Map([[cls.id, cls.name]]),
      prefs.timezone
    );

    await this.logAndDispatchEvent(auth, {
      operation: 'assignment.created',
      resourceType: 'assignment',
      resourceId: created.id,
      resourceTitle: created.title,
      summary: `${auth.integrationName} created "${created.title}".`,
      reversible: true,
      undoPayload: { action: 'delete_assignment', assignment_id: created.id },
      webhookEvent: 'assignment.created',
      webhookPayload: {
        id: formatted.id,
        class_id: formatted.class_id,
        title: formatted.title,
        due_date: formatted.due_date,
        due_time: formatted.due_time,
        due_timezone: formatted.due_timezone,
        version: formatted.version,
      },
    });

    return formatted;
  }

  async updateAssignment(
    auth: IntegrationAuthContext,
    assignmentId: string,
    input: unknown,
    ifMatchVersion?: number
  ): Promise<ApiAssignment> {
    const parsed = parseOrThrow(updateAssignmentSchema, input);
    const keys = Object.keys(parsed).filter((k) => k !== 'expected_version');
    const isCompletionOnly =
      keys.includes('completed') &&
      keys.every((k) => k === 'completed' || k === 'external_submission_status');

    if (isCompletionOnly) {
      if (
        !hasAnyScope(auth.scopes, ['assignments:complete', 'assignments:write'])
      ) {
        throw new IntegrationError({
          status: 403,
          code: 'insufficient_scope',
          message: 'Requires assignments:complete or assignments:write scope.',
          requiredScopes: ['assignments:complete'],
        });
      }
    } else {
      this.requireScopes(auth, ['assignments:write']);
      if (parsed.completed !== undefined) {
        if (
          !hasAnyScope(auth.scopes, ['assignments:complete', 'assignments:write'])
        ) {
          throw new IntegrationError({
            status: 403,
            code: 'insufficient_scope',
            message: 'Requires assignments:complete scope to change completion.',
            requiredScopes: ['assignments:complete'],
          });
        }
      }
    }

    const existing = await this.repo.getAssignmentById(auth.userId, assignmentId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assignment not found.',
      });
    }

    const prefs = await this.repo.getPreferences(auth.userId);
    const classes = await this.repo.listClasses(auth.userId);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    if (parsed.class_id && !classNames.has(parsed.class_id)) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Destination class_id was not found on this account.',
      });
    }

    const patch: Partial<AssignmentRecord> = {};
    if (parsed.class_id !== undefined) patch.class_id = parsed.class_id;
    if (parsed.title !== undefined) patch.title = parsed.title;
    if (parsed.description !== undefined) patch.description = parsed.description;
    if (parsed.personal_notes !== undefined) {
      patch.personal_notes = parsed.personal_notes;
    }
    if (parsed.priority !== undefined) patch.priority = parsed.priority;
    if (parsed.assignment_type !== undefined) {
      patch.assignment_type = parsed.assignment_type;
    }
    if (parsed.estimated_minutes !== undefined) {
      patch.estimated_minutes = parsed.estimated_minutes;
    }
    if (parsed.pinned !== undefined) patch.pinned = parsed.pinned;
    if (parsed.links !== undefined) patch.links = sanitizeHomeworkLinks(parsed.links);
    if (parsed.subtasks !== undefined) {
      patch.subtasks = sanitizeSubtasks(parsed.subtasks);
    }
    if (parsed.external_url !== undefined) patch.external_url = parsed.external_url;
    if (parsed.external_updated_at !== undefined) {
      patch.external_updated_at = parsed.external_updated_at;
    }
    if (parsed.external_submission_status !== undefined) {
      patch.external_submission_status = parsed.external_submission_status;
    }
    if (parsed.completed !== undefined) {
      patch.completed = parsed.completed;
      patch.completed_at = parsed.completed ? this.now().toISOString() : null;
    }

    if (
      parsed.due_date !== undefined ||
      parsed.due_time !== undefined ||
      parsed.due_at !== undefined ||
      parsed.due_timezone !== undefined ||
      parsed.due_date_only !== undefined
    ) {
      const currentDeadline = formatAssignmentDeadlines(existing, prefs.timezone);
      try {
        const nextDeadline = normalizeDeadlineInput(
          {
            due_date: parsed.due_date ?? currentDeadline.due_date_local,
            due_time:
              parsed.due_time !== undefined
                ? parsed.due_time
                : currentDeadline.due_time_local,
            due_at: parsed.due_at,
            due_timezone: parsed.due_timezone ?? currentDeadline.due_timezone,
            due_date_only:
              parsed.due_date_only !== undefined
                ? parsed.due_date_only
                : parsed.due_time !== undefined
                  ? parsed.due_time === null
                  : currentDeadline.due_date_only,
          },
          prefs.timezone
        );
        patch.due_date = nextDeadline.due_date_iso;
        patch.due_date_only = nextDeadline.due_date_only;
        patch.due_date_local = nextDeadline.due_date_local;
        patch.due_time_local = nextDeadline.due_time_local;
        patch.due_timezone = nextDeadline.due_timezone;
      } catch (err) {
        throw new IntegrationError({
          status: 400,
          code: 'validation_error',
          message: err instanceof Error ? err.message : 'Invalid deadline update.',
        });
      }
    }

    const expectedVersion = ifMatchVersion ?? parsed.expected_version;
    const { record, conflict } = await this.repo.updateAssignment(
      auth.userId,
      assignmentId,
      patch,
      {
        expectedVersion,
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId:
          auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Assignment was modified since your last read.',
        details: {
          current_version: record.version,
          current_resource: this.formatAssignment(record, classNames, prefs.timezone),
        },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assignment not found.',
      });
    }

    const formatted = this.formatAssignment(record, classNames, prefs.timezone);
    const completionChanged = existing.completed !== record.completed;
    const operation = completionChanged
      ? record.completed
        ? 'assignment.completed'
        : 'assignment.reopened'
      : 'assignment.updated';

    const previousSnapshot: Record<string, unknown> = {};
    for (const key of Object.keys(patch)) {
      previousSnapshot[key] = (existing as unknown as Record<string, unknown>)[key];
    }

    await this.logAndDispatchEvent(auth, {
      operation,
      resourceType: 'assignment',
      resourceId: record.id,
      resourceTitle: record.title,
      summary: completionChanged
        ? `${auth.integrationName} ${record.completed ? 'marked' : 'reopened'} "${record.title}"${record.completed ? ' complete' : ''}.`
        : `${auth.integrationName} updated "${record.title}".`,
      reversible: true,
      undoPayload: {
        action: 'restore_assignment',
        assignment_id: record.id,
        previous: previousSnapshot,
      },
      webhookEvent: operation as WebhookEventType,
      webhookPayload: {
        id: formatted.id,
        class_id: formatted.class_id,
        title: formatted.title,
        completed: formatted.completed,
        due_date: formatted.due_date,
        due_time: formatted.due_time,
        version: formatted.version,
      },
    });

    return formatted;
  }

  async completeAssignment(
    auth: IntegrationAuthContext,
    assignmentId: string,
    input: unknown = {},
    ifMatchVersion?: number
  ): Promise<ApiAssignment> {
    if (!hasAnyScope(auth.scopes, ['assignments:complete', 'assignments:write'])) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: 'Requires assignments:complete scope.',
        requiredScopes: ['assignments:complete'],
      });
    }
    const parsed = parseOrThrow(assignmentStateActionSchema, input ?? {});
    return this.updateAssignment(
      auth,
      assignmentId,
      {
        completed: true,
        ...(parsed.external_submission_status
          ? { external_submission_status: parsed.external_submission_status }
          : {}),
        ...(parsed.expected_version ? { expected_version: parsed.expected_version } : {}),
      },
      ifMatchVersion
    );
  }

  async reopenAssignment(
    auth: IntegrationAuthContext,
    assignmentId: string,
    input: unknown = {},
    ifMatchVersion?: number
  ): Promise<ApiAssignment> {
    if (!hasAnyScope(auth.scopes, ['assignments:complete', 'assignments:write'])) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: 'Requires assignments:complete scope.',
        requiredScopes: ['assignments:complete'],
      });
    }
    const parsed = parseOrThrow(assignmentStateActionSchema, input ?? {});
    return this.updateAssignment(
      auth,
      assignmentId,
      {
        completed: false,
        ...(parsed.external_submission_status
          ? { external_submission_status: parsed.external_submission_status }
          : {}),
        ...(parsed.expected_version ? { expected_version: parsed.expected_version } : {}),
      },
      ifMatchVersion
    );
  }

  async deleteAssignment(
    auth: IntegrationAuthContext,
    assignmentId: string
  ): Promise<{ deleted: true; id: string }> {
    this.requireScopes(auth, ['assignments:delete']);
    const existing = await this.repo.getAssignmentById(auth.userId, assignmentId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assignment not found.',
      });
    }
    const ok = await this.repo.deleteAssignment(auth.userId, assignmentId, {
      actor: auth.credentialType === 'session' ? 'user' : 'integration',
      credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
    });
    if (!ok) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assignment could not be deleted.',
      });
    }
    await this.logAndDispatchEvent(auth, {
      operation: 'assignment.deleted',
      resourceType: 'assignment',
      resourceId: assignmentId,
      resourceTitle: existing.title,
      summary: `${auth.integrationName} deleted "${existing.title}".`,
      reversible: true,
      undoPayload: {
        action: 'recreate_assignment',
        record: existing,
      },
      webhookEvent: 'assignment.deleted',
      webhookPayload: { id: assignmentId, title: existing.title },
    });
    return { deleted: true, id: assignmentId };
  }

  async upsertExternalAssignment(
    auth: IntegrationAuthContext,
    input: unknown,
    ifMatchVersion?: number
  ): Promise<{
    action: 'created' | 'updated' | 'unchanged';
    assignment: ApiAssignment;
    preserved_personal_fields: string[];
  }> {
    this.requireScopes(auth, ['assignments:write']);
    const parsed = parseOrThrow(upsertExternalAssignmentSchema, input);
    if (parsed.completed !== undefined) {
      if (!hasAnyScope(auth.scopes, ['assignments:complete', 'assignments:write'])) {
        throw new IntegrationError({
          status: 403,
          code: 'insufficient_scope',
          message: 'Requires assignments:complete scope to change completion.',
          requiredScopes: ['assignments:complete'],
        });
      }
    }

    const prefs = await this.repo.getPreferences(auth.userId);
    const classes = await this.repo.listClasses(auth.userId);

    // Resolve destination class deterministically:
    // 1. explicit class_id -> 2. external_course_id -> 3. normalized class_name -> 4. optional auto_create_class
    let targetClass: ClassRecord | undefined;
    if (parsed.class_id) {
      targetClass = classes.find((c) => c.id === parsed.class_id);
      if (!targetClass) {
        throw new IntegrationError({
          status: 400,
          code: 'validation_error',
          message: 'Specified class_id does not exist on this account.',
        });
      }
    } else {
      if (parsed.external_course_id) {
        targetClass = classes.find(
          (c) =>
            c.source_provider === parsed.source_provider &&
            c.external_id === parsed.external_course_id
        );
      }
      if (!targetClass && parsed.class_name) {
        const needle = normalizeNameKey(parsed.class_name);
        targetClass =
          classes.find((c) => normalizeNameKey(c.name) === needle) ??
          classes.find((c) => {
            const cname = normalizeNameKey(c.name);
            return (
              needle.length >= 4 &&
              (cname.includes(needle) || needle.includes(cname))
            );
          });
      }
      if (!targetClass && parsed.auto_create_class && parsed.class_name) {
        this.requireScopes(auth, ['classes:write']);
        targetClass = await this.repo.createClass(auth.userId, {
          name: parsed.class_name,
          source_provider: parsed.source_provider,
          external_id: parsed.external_course_id ?? null,
          external_account_id: parsed.external_account_id ?? null,
          last_synced_at: this.now().toISOString(),
          sync_status: 'synced',
        });
        classes.push(targetClass);
      }
    }

    if (!targetClass) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message:
          'Could not resolve target class. Pass class_id, a matching class_name/external_course_id, or set auto_create_class=true.',
      });
    }

    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    let normalizedDeadline;
    try {
      normalizedDeadline = normalizeDeadlineInput(
        {
          due_date: parsed.due_date,
          due_time: parsed.due_time,
          due_at: parsed.due_at,
          due_timezone: parsed.due_timezone,
          due_date_only: parsed.due_date_only,
        },
        prefs.timezone
      );
    } catch (err) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: err instanceof Error ? err.message : 'Invalid deadline.',
      });
    }

    const existing = await this.repo.findAssignmentByExternal(
      auth.userId,
      parsed.source_provider,
      parsed.external_id,
      parsed.external_account_id
    );

    const nowIso = this.now().toISOString();

    if (!existing) {
      const created = await this.repo.createAssignment(
        auth.userId,
        {
          class_id: targetClass.id,
          title: parsed.title,
          description: parsed.description ?? null,
          personal_notes: null,
          due_date: normalizedDeadline.due_date_iso,
          due_date_only: normalizedDeadline.due_date_only,
          due_date_local: normalizedDeadline.due_date_local,
          due_time_local: normalizedDeadline.due_time_local,
          due_timezone: normalizedDeadline.due_timezone,
          priority: parsed.priority ?? 'medium',
          assignment_type: parsed.assignment_type ?? 'homework',
          estimated_minutes: parsed.estimated_minutes ?? null,
          completed: parsed.completed ?? false,
          completed_at: parsed.completed ? nowIso : null,
          pinned: false,
          links: sanitizeHomeworkLinks(parsed.links),
          subtasks: [],
          source_provider: parsed.source_provider,
          external_id: parsed.external_id,
          external_account_id: parsed.external_account_id ?? null,
          external_course_id: parsed.external_course_id ?? null,
          external_url: parsed.external_url ?? null,
          last_synced_at: nowIso,
          external_updated_at: parsed.external_updated_at ?? null,
          sync_status: 'synced',
          external_submission_status:
            parsed.external_submission_status ?? 'unknown',
        },
        {
          actor: 'integration',
          credentialId:
            auth.credentialType === 'session' ? null : auth.credentialId,
        }
      );

      const formatted = this.formatAssignment(created, classNames, prefs.timezone);
      await this.logAndDispatchEvent(auth, {
        operation: 'assignment.created',
        resourceType: 'assignment',
        resourceId: created.id,
        resourceTitle: created.title,
        summary: `${auth.integrationName} synced new assignment "${created.title}".`,
        reversible: true,
        undoPayload: { action: 'delete_assignment', assignment_id: created.id },
        webhookEvent: 'assignment.created',
        webhookPayload: {
          id: formatted.id,
          class_id: formatted.class_id,
          title: formatted.title,
          source_provider: formatted.source_provider,
          external_id: formatted.external_id,
          version: formatted.version,
        },
      });
      return {
        action: 'created',
        assignment: formatted,
        preserved_personal_fields: [],
      };
    }

    const expectedVersion = ifMatchVersion ?? parsed.expected_version;
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Assignment version changed before upsert.',
        details: {
          current_version: existing.version,
          current_resource: this.formatAssignment(
            existing,
            classNames,
            prefs.timezone
          ),
        },
      });
    }

    if (
      parsed.conflict_policy === 'fail_on_user_edit' &&
      existing.user_modified_at &&
      (!existing.last_synced_at ||
        existing.user_modified_at > existing.last_synced_at)
    ) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message:
          'User edited this assignment after the last sync. Reconcile changes before overwriting.',
        details: {
          current_version: existing.version,
          user_modified_at: existing.user_modified_at,
          last_synced_at: existing.last_synced_at,
          current_resource: this.formatAssignment(
            existing,
            classNames,
            prefs.timezone
          ),
        },
      });
    }

    // Preserve personally managed fields: personal_notes, subtasks, pinned,
    // estimated_minutes (unless explicitly supplied), and merge links by URL
    // without wiping personal links.
    const preservedFields: string[] = [];
    if (existing.personal_notes) preservedFields.push('personal_notes');
    if (existing.subtasks?.length) preservedFields.push('subtasks');
    if (existing.pinned) preservedFields.push('pinned');
    if (existing.estimated_minutes !== null && parsed.estimated_minutes === undefined) {
      preservedFields.push('estimated_minutes');
    }

    const mergedLinks = [...(existing.links || [])];
    if (parsed.links?.length) {
      const existingUrls = new Set(mergedLinks.map((l) => l.url));
      for (const incoming of sanitizeHomeworkLinks(parsed.links)) {
        if (!existingUrls.has(incoming.url)) {
          mergedLinks.push(incoming);
          existingUrls.add(incoming.url);
        }
      }
      if ((existing.links || []).length > 0) preservedFields.push('links');
    }

    const existingDeadline = formatAssignmentDeadlines(existing, prefs.timezone);
    const hasMeaningfulChange =
      existing.title !== parsed.title ||
      (parsed.description !== undefined &&
        (existing.description ?? null) !== (parsed.description ?? null)) ||
      existing.class_id !== targetClass.id ||
      existingDeadline.due_date_local !== normalizedDeadline.due_date_local ||
      existingDeadline.due_time_local !== normalizedDeadline.due_time_local ||
      existingDeadline.due_date_only !== normalizedDeadline.due_date_only ||
      (parsed.external_url !== undefined &&
        (existing.external_url ?? null) !== (parsed.external_url ?? null)) ||
      (parsed.external_submission_status !== undefined &&
        existing.external_submission_status !==
          parsed.external_submission_status) ||
      (parsed.completed !== undefined && existing.completed !== parsed.completed);

    if (!hasMeaningfulChange) {
      return {
        action: 'unchanged',
        assignment: this.formatAssignment(existing, classNames, prefs.timezone),
        preserved_personal_fields: preservedFields,
      };
    }

    const patch: Partial<AssignmentRecord> = {
      class_id: targetClass.id,
      title: parsed.title,
      ...(parsed.description !== undefined
        ? { description: parsed.description }
        : {}),
      due_date: normalizedDeadline.due_date_iso,
      due_date_only: normalizedDeadline.due_date_only,
      due_date_local: normalizedDeadline.due_date_local,
      due_time_local: normalizedDeadline.due_time_local,
      due_timezone: normalizedDeadline.due_timezone,
      external_course_id:
        parsed.external_course_id ?? existing.external_course_id,
      external_url:
        parsed.external_url !== undefined
          ? parsed.external_url
          : existing.external_url,
      external_updated_at:
        parsed.external_updated_at !== undefined
          ? parsed.external_updated_at
          : existing.external_updated_at,
      last_synced_at: nowIso,
      sync_status: 'synced',
      ...(parsed.links !== undefined ? { links: mergedLinks } : {}),
      ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
      ...(parsed.assignment_type !== undefined
        ? { assignment_type: parsed.assignment_type }
        : {}),
      ...(parsed.estimated_minutes !== undefined
        ? { estimated_minutes: parsed.estimated_minutes }
        : {}),
      ...(parsed.external_submission_status !== undefined
        ? { external_submission_status: parsed.external_submission_status }
        : {}),
      ...(parsed.completed !== undefined
        ? {
            completed: parsed.completed,
            completed_at: parsed.completed ? nowIso : null,
          }
        : {}),
    };

    const { record } = await this.repo.updateAssignment(
      auth.userId,
      existing.id,
      patch,
      {
        actor: 'integration',
        credentialId:
          auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    const updatedRecord = record!;
    const formatted = this.formatAssignment(
      updatedRecord,
      classNames,
      prefs.timezone
    );

    const completionChanged = existing.completed !== updatedRecord.completed;
    const webhookEvent: WebhookEventType = completionChanged
      ? updatedRecord.completed
        ? 'assignment.completed'
        : 'assignment.reopened'
      : 'assignment.updated';

    await this.logAndDispatchEvent(auth, {
      operation: webhookEvent,
      resourceType: 'assignment',
      resourceId: updatedRecord.id,
      resourceTitle: updatedRecord.title,
      summary: `${auth.integrationName} synced updates to "${updatedRecord.title}".`,
      webhookEvent,
      webhookPayload: {
        id: formatted.id,
        class_id: formatted.class_id,
        title: formatted.title,
        due_date: formatted.due_date,
        due_time: formatted.due_time,
        completed: formatted.completed,
        external_submission_status: formatted.external_submission_status,
        version: formatted.version,
      },
    });

    return {
      action: 'updated',
      assignment: formatted,
      preserved_personal_fields: preservedFields,
    };
  }

  // -------------------------------------------------------------------------
  // Assessments (Tests)
  // -------------------------------------------------------------------------

  async listAssessments(
    auth: IntegrationAuthContext,
    query: {
      class_id?: string | null;
      status?: string | null;
      assessment_type?: string | null;
      date_after?: string | null;
      date_before?: string | null;
      tomorrow?: string | boolean | null;
      upcoming_only?: string | boolean | null;
      preparation_status?: string | null;
      cursor?: string | null;
      limit?: string | number | null;
    } = {}
  ): Promise<PaginatedResponse<ApiAssessment>> {
    this.requireScopes(auth, ['assessments:read']);
    const limit = parseLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const includeGrades = hasScope(auth.scopes, 'grades:read');

    const [prefs, classes, rows] = await Promise.all([
      this.repo.getPreferences(auth.userId),
      this.repo.listClasses(auth.userId),
      this.repo.listAssessments(auth.userId),
    ]);
    const tz = normalizeTimeZone(prefs.timezone);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    let items = rows.map((t) =>
      this.formatAssessment(t, classNames, tz, includeGrades, auth.userId)
    );

    if (query.class_id) {
      items = items.filter((i) => i.class_id === query.class_id);
    }
    if (query.status) {
      items = items.filter((i) => i.status === query.status);
    }
    if (query.assessment_type) {
      items = items.filter(
        (i) => i.assessment_type.toLowerCase() === query.assessment_type!.toLowerCase()
      );
    }
    if (query.preparation_status) {
      items = items.filter((i) => i.preparation_status === query.preparation_status);
    }
    if (query.tomorrow === true || query.tomorrow === 'true') {
      const tomorrowLocal = addLocalDays(todayInTimeZone(tz, this.now()), 1);
      items = items.filter((i) => i.scheduled_date === tomorrowLocal);
    }
    if (query.upcoming_only === true || query.upcoming_only === 'true') {
      const todayLocal = todayInTimeZone(tz, this.now());
      items = items.filter(
        (i) => isAssessmentPending(i.status) && i.scheduled_date >= todayLocal
      );
    }
    if (query.date_after) {
      items = items.filter((i) => i.scheduled_date >= query.date_after!.slice(0, 10));
    }
    if (query.date_before) {
      items = items.filter((i) => i.scheduled_date <= query.date_before!.slice(0, 10));
    }

    items.sort(
      (a, b) =>
        a.scheduled_date.localeCompare(b.scheduled_date) ||
        (a.scheduled_time || '').localeCompare(b.scheduled_time || '') ||
        a.id.localeCompare(b.id)
    );
    const totalCount = items.length;
    if (cursor) {
      items = items.filter(
        (i) =>
          i.scheduled_date > cursor.sortKey ||
          (i.scheduled_date === cursor.sortKey && i.id > cursor.id)
      );
    }
    const page = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = page[page.length - 1];
    return {
      items: page,
      pagination: {
        limit,
        has_more: hasMore,
        next_cursor:
          hasMore && last
            ? encodeCursor({ sortKey: last.scheduled_date, id: last.id })
            : null,
        total_count: totalCount,
      },
    };
  }

  async getAssessment(
    auth: IntegrationAuthContext,
    assessmentId: string
  ): Promise<ApiAssessment> {
    this.requireScopes(auth, ['assessments:read']);
    const [prefs, classes, row] = await Promise.all([
      this.repo.getPreferences(auth.userId),
      this.repo.listClasses(auth.userId),
      this.repo.getAssessmentById(auth.userId, assessmentId),
    ]);
    if (!row) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment not found.',
      });
    }
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    return this.formatAssessment(
      row,
      classNames,
      prefs.timezone,
      hasScope(auth.scopes, 'grades:read'),
      auth.userId
    );
  }

  async createAssessment(
    auth: IntegrationAuthContext,
    input: unknown
  ): Promise<ApiAssessment> {
    this.requireScopes(auth, ['assessments:write']);
    const parsed = parseOrThrow(createAssessmentSchema, input);
    const cls = await this.repo.getClassById(auth.userId, parsed.class_id);
    if (!cls) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Specified class_id was not found on this account.',
      });
    }

    const prefs = await this.repo.getPreferences(auth.userId);
    const scheduledTz = normalizeTimeZone(parsed.scheduled_timezone || prefs.timezone);
    const cleanTime = parsed.scheduled_time
      ? parsed.scheduled_time.length === 5
        ? `${parsed.scheduled_time}:00`
        : parsed.scheduled_time
      : null;
    const allDay = parsed.all_day ?? !cleanTime;

    const created = await this.repo.createAssessment(
      auth.userId,
      {
        class_id: parsed.class_id,
        title: parsed.title,
        description: parsed.description ?? null,
        test_date: parsed.scheduled_date,
        test_time: allDay ? null : cleanTime,
        all_day: allDay,
        scheduled_timezone: scheduledTz,
        test_type: parsed.assessment_type,
        topics: parsed.topics ?? [],
        study_materials: sanitizeMaterials(parsed.study_materials),
        review_guide_links: sanitizeMaterials(parsed.review_guide_links),
        preparation_status: parsed.preparation_status,
        importance: parsed.importance,
        date_confidence: parsed.date_confidence,
        status: parsed.status,
        priority: parsed.priority,
        location: parsed.location ?? null,
        duration: parsed.duration_minutes ?? null,
        notes: parsed.notes ?? null,
        personal_notes: parsed.personal_notes ?? null,
        score: null,
        max_score: null,
        grade: null,
        weight: null,
        completed_at:
          parsed.status === 'taken' || parsed.status === 'completed'
            ? this.now().toISOString()
            : null,
        source_provider: parsed.source_provider,
        external_id: parsed.external_id ?? null,
        external_account_id: parsed.external_account_id ?? null,
        external_course_id: parsed.external_course_id ?? null,
        external_url: parsed.external_url ?? null,
        last_synced_at: parsed.external_id ? this.now().toISOString() : null,
        external_updated_at: null,
        sync_status: 'synced',
      },
      {
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    const formatted = this.formatAssessment(
      created,
      new Map([[cls.id, cls.name]]),
      prefs.timezone,
      hasScope(auth.scopes, 'grades:read'),
      auth.userId
    );

    await this.logAndDispatchEvent(auth, {
      operation: 'assessment.created',
      resourceType: 'assessment',
      resourceId: created.id,
      resourceTitle: created.title,
      summary: `${auth.integrationName} added ${created.test_type} "${created.title}" on ${created.test_date}.`,
      reversible: true,
      undoPayload: { action: 'delete_assessment', assessment_id: created.id },
      webhookEvent: 'assessment.created',
      webhookPayload: {
        id: formatted.id,
        class_id: formatted.class_id,
        title: formatted.title,
        assessment_type: formatted.assessment_type,
        scheduled_date: formatted.scheduled_date,
        version: formatted.version,
      },
    });

    return formatted;
  }

  async updateAssessment(
    auth: IntegrationAuthContext,
    assessmentId: string,
    input: unknown,
    ifMatchVersion?: number
  ): Promise<ApiAssessment> {
    this.requireScopes(auth, ['assessments:write']);
    const parsed = parseOrThrow(updateAssessmentSchema, input);
    const existing = await this.repo.getAssessmentById(auth.userId, assessmentId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment not found.',
      });
    }

    const prefs = await this.repo.getPreferences(auth.userId);
    const classes = await this.repo.listClasses(auth.userId);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    if (parsed.class_id && !classNames.has(parsed.class_id)) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Destination class_id was not found.',
      });
    }

    const patch: Partial<AssessmentRecord> = {};
    if (parsed.class_id !== undefined) patch.class_id = parsed.class_id;
    if (parsed.title !== undefined) patch.title = parsed.title;
    if (parsed.description !== undefined) patch.description = parsed.description;
    if (parsed.assessment_type !== undefined) patch.test_type = parsed.assessment_type;
    if (parsed.scheduled_date !== undefined) patch.test_date = parsed.scheduled_date;
    if (parsed.scheduled_timezone !== undefined) {
      patch.scheduled_timezone = normalizeTimeZone(parsed.scheduled_timezone);
    }
    if (parsed.scheduled_time !== undefined) {
      patch.test_time = parsed.scheduled_time
        ? parsed.scheduled_time.length === 5
          ? `${parsed.scheduled_time}:00`
          : parsed.scheduled_time
        : null;
      if (parsed.all_day === undefined) {
        patch.all_day = patch.test_time === null;
      }
    }
    if (parsed.all_day !== undefined) {
      patch.all_day = parsed.all_day;
      if (parsed.all_day) patch.test_time = null;
    }
    if (parsed.duration_minutes !== undefined) patch.duration = parsed.duration_minutes;
    if (parsed.location !== undefined) patch.location = parsed.location;
    if (parsed.topics !== undefined) patch.topics = parsed.topics;
    if (parsed.study_materials !== undefined) {
      patch.study_materials = sanitizeMaterials(parsed.study_materials);
    }
    if (parsed.review_guide_links !== undefined) {
      patch.review_guide_links = sanitizeMaterials(parsed.review_guide_links);
    }
    if (parsed.preparation_status !== undefined) {
      patch.preparation_status = parsed.preparation_status;
    }
    if (parsed.importance !== undefined) patch.importance = parsed.importance;
    if (parsed.date_confidence !== undefined) {
      patch.date_confidence = parsed.date_confidence;
    }
    if (parsed.status !== undefined) {
      patch.status = parsed.status;
      if (parsed.status === 'taken' || parsed.status === 'completed') {
        patch.completed_at = this.now().toISOString();
      }
    }
    if (parsed.priority !== undefined) patch.priority = parsed.priority;
    if (parsed.notes !== undefined) patch.notes = parsed.notes;
    if (parsed.personal_notes !== undefined) {
      patch.personal_notes = parsed.personal_notes;
    }

    const expectedVersion = ifMatchVersion ?? parsed.expected_version;
    const { record, conflict } = await this.repo.updateAssessment(
      auth.userId,
      assessmentId,
      patch,
      {
        expectedVersion,
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Assessment was modified since your last read.',
        details: {
          current_version: record.version,
          current_resource: this.formatAssessment(
            record,
            classNames,
            prefs.timezone,
            hasScope(auth.scopes, 'grades:read'),
            auth.userId
          ),
        },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment not found.',
      });
    }

    const formatted = this.formatAssessment(
      record,
      classNames,
      prefs.timezone,
      hasScope(auth.scopes, 'grades:read'),
      auth.userId
    );

    await this.logAndDispatchEvent(auth, {
      operation: 'assessment.updated',
      resourceType: 'assessment',
      resourceId: record.id,
      resourceTitle: record.title,
      summary: `${auth.integrationName} updated assessment "${record.title}".`,
      webhookEvent: 'assessment.updated',
      webhookPayload: {
        id: formatted.id,
        class_id: formatted.class_id,
        title: formatted.title,
        scheduled_date: formatted.scheduled_date,
        preparation_status: formatted.preparation_status,
        version: formatted.version,
      },
    });

    return formatted;
  }

  async deleteAssessment(
    auth: IntegrationAuthContext,
    assessmentId: string
  ): Promise<{ deleted: true; id: string }> {
    this.requireScopes(auth, ['assessments:delete']);
    const existing = await this.repo.getAssessmentById(auth.userId, assessmentId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment not found.',
      });
    }
    const ok = await this.repo.deleteAssessment(auth.userId, assessmentId, {
      actor: auth.credentialType === 'session' ? 'user' : 'integration',
      credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
    });
    if (!ok) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment could not be deleted.',
      });
    }
    await this.logAndDispatchEvent(auth, {
      operation: 'assessment.deleted',
      resourceType: 'assessment',
      resourceId: assessmentId,
      resourceTitle: existing.title,
      summary: `${auth.integrationName} deleted assessment "${existing.title}".`,
      webhookEvent: 'assessment.deleted',
      webhookPayload: { id: assessmentId, title: existing.title },
    });
    return { deleted: true, id: assessmentId };
  }

  // -------------------------------------------------------------------------
  // Calendar & Events
  // -------------------------------------------------------------------------

  async getUnifiedCalendar(
    auth: IntegrationAuthContext,
    query: { start_date?: string | null; end_date?: string | null } = {}
  ) {
    this.requireScopes(auth, ['calendar:read']);
    const prefs = await this.repo.getPreferences(auth.userId);
    const tz = normalizeTimeZone(prefs.timezone);
    const startDate =
      query.start_date?.slice(0, 10) || todayInTimeZone(tz, this.now());
    const endDate =
      query.end_date?.slice(0, 10) || addLocalDays(startDate, 30);

    const [classes, rawAssignments, rawAssessments, rawEvents] =
      await Promise.all([
        this.repo.listClasses(auth.userId),
        hasScope(auth.scopes, 'assignments:read')
          ? this.repo.listAssignments(auth.userId)
          : Promise.resolve([]),
        hasScope(auth.scopes, 'assessments:read')
          ? this.repo.listAssessments(auth.userId)
          : Promise.resolve([]),
        this.repo.listCalendarEvents(auth.userId),
      ]);

    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    const assignments = rawAssignments
      .map((a) => this.formatAssignment(a, classNames, tz))
      .filter((a) => a.due_date >= startDate && a.due_date <= endDate);

    const assessments = rawAssessments
      .map((t) =>
        this.formatAssessment(
          t,
          classNames,
          tz,
          hasScope(auth.scopes, 'grades:read'),
          auth.userId
        )
      )
      .filter((t) => t.scheduled_date >= startDate && t.scheduled_date <= endDate);

    const events = rawEvents
      .map((e) => this.formatCalendarEvent(e, classNames))
      .filter((e) => e.start_date >= startDate && e.start_date <= endDate);

    const schoolEvents = schoolYear2026_2027
      .map((se) => ({
        id: se.id,
        title: se.title,
        type: se.type,
        start_date: se.startDate.toISOString().slice(0, 10),
        end_date: se.endDate ? se.endDate.toISOString().slice(0, 10) : null,
        all_day: se.allDay ?? true,
        description: se.description ?? null,
        color: se.color ?? null,
      }))
      .filter(
        (se) =>
          (se.end_date ?? se.start_date) >= startDate &&
          se.start_date <= endDate
      );

    return {
      timezone: tz,
      range: { start_date: startDate, end_date: endDate },
      assignments,
      assessments,
      events,
      school_calendar_events: schoolEvents,
    };
  }

  async listCalendarEvents(
    auth: IntegrationAuthContext,
    query: {
      start_date?: string | null;
      end_date?: string | null;
      class_id?: string | null;
      event_type?: string | null;
      cursor?: string | null;
      limit?: string | number | null;
    } = {}
  ): Promise<PaginatedResponse<ApiCalendarEvent>> {
    this.requireScopes(auth, ['calendar:read']);
    const limit = parseLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const [classes, rows] = await Promise.all([
      this.repo.listClasses(auth.userId),
      this.repo.listCalendarEvents(auth.userId),
    ]);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    let items = rows.map((e) => this.formatCalendarEvent(e, classNames));
    if (query.class_id) items = items.filter((e) => e.class_id === query.class_id);
    if (query.event_type) items = items.filter((e) => e.event_type === query.event_type);
    if (query.start_date) {
      const s = query.start_date.slice(0, 10);
      items = items.filter((e) => (e.end_date ?? e.start_date) >= s);
    }
    if (query.end_date) {
      const end = query.end_date.slice(0, 10);
      items = items.filter((e) => e.start_date <= end);
    }

    items.sort(
      (a, b) => a.start_at.localeCompare(b.start_at) || a.id.localeCompare(b.id)
    );
    const totalCount = items.length;
    if (cursor) {
      items = items.filter(
        (e) =>
          e.start_at > cursor.sortKey ||
          (e.start_at === cursor.sortKey && e.id > cursor.id)
      );
    }
    const page = items.slice(0, limit);
    const hasMore = items.length > limit;
    const last = page[page.length - 1];
    return {
      items: page,
      pagination: {
        limit,
        has_more: hasMore,
        next_cursor:
          hasMore && last
            ? encodeCursor({ sortKey: last.start_at, id: last.id })
            : null,
        total_count: totalCount,
      },
    };
  }

  async getCalendarEvent(
    auth: IntegrationAuthContext,
    eventId: string
  ): Promise<ApiCalendarEvent> {
    this.requireScopes(auth, ['calendar:read']);
    const [classes, ev] = await Promise.all([
      this.repo.listClasses(auth.userId),
      this.repo.getCalendarEventById(auth.userId, eventId),
    ]);
    if (!ev) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Calendar event not found.',
      });
    }
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    return this.formatCalendarEvent(ev, classNames);
  }

  async createCalendarEvent(
    auth: IntegrationAuthContext,
    input: unknown
  ): Promise<ApiCalendarEvent> {
    this.requireScopes(auth, ['calendar:write']);
    const parsed = parseOrThrow(createCalendarEventSchema, input);
    const prefs = await this.repo.getPreferences(auth.userId);
    const classes = await this.repo.listClasses(auth.userId);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    if (parsed.class_id && !classNames.has(parsed.class_id)) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Specified class_id was not found.',
      });
    }

    const tz = normalizeTimeZone(parsed.timezone || prefs.timezone);
    const startTime = parsed.all_day
      ? null
      : parsed.start_time
        ? parsed.start_time.length === 5
          ? `${parsed.start_time}:00`
          : parsed.start_time
        : '09:00:00';
    const endTime = parsed.all_day
      ? null
      : parsed.end_time
        ? parsed.end_time.length === 5
          ? `${parsed.end_time}:00`
          : parsed.end_time
        : null;

    const startAt = parsed.all_day
      ? `${parsed.start_date}T00:00:00.000Z`
      : localDateTimeToUtc(parsed.start_date, startTime!, tz).utcIso;
    const endDateStr = parsed.end_date ?? parsed.start_date;
    const endAt = parsed.all_day
      ? parsed.end_date
        ? `${parsed.end_date}T23:59:59.000Z`
        : null
      : endTime
        ? localDateTimeToUtc(endDateStr, endTime, tz).utcIso
        : null;

    const created = await this.repo.createCalendarEvent(
      auth.userId,
      {
        class_id: parsed.class_id ?? null,
        title: parsed.title,
        description: parsed.description ?? null,
        personal_notes: parsed.personal_notes ?? null,
        event_type: parsed.event_type,
        location: parsed.location ?? null,
        color: parsed.color ?? null,
        all_day: parsed.all_day,
        start_date: parsed.start_date,
        end_date: parsed.end_date ?? null,
        start_time: startTime,
        end_time: endTime,
        start_at: startAt,
        end_at: endAt,
        timezone: tz,
        source_provider: parsed.source_provider,
        external_id: parsed.external_id ?? null,
        external_account_id: parsed.external_account_id ?? null,
        external_url: parsed.external_url ?? null,
        last_synced_at: parsed.external_id ? this.now().toISOString() : null,
        external_updated_at: null,
        sync_status: 'synced',
      },
      {
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    const formatted = this.formatCalendarEvent(created, classNames);
    await this.logAndDispatchEvent(auth, {
      operation: 'calendar.event.created',
      resourceType: 'calendar_event',
      resourceId: created.id,
      resourceTitle: created.title,
      summary: `${auth.integrationName} added calendar event "${created.title}" on ${created.start_date}.`,
      reversible: true,
      undoPayload: { action: 'delete_calendar_event', event_id: created.id },
      webhookEvent: 'calendar.event.created',
      webhookPayload: {
        id: formatted.id,
        title: formatted.title,
        start_date: formatted.start_date,
        event_type: formatted.event_type,
        version: formatted.version,
      },
    });
    return formatted;
  }

  async updateCalendarEvent(
    auth: IntegrationAuthContext,
    eventId: string,
    input: unknown,
    ifMatchVersion?: number
  ): Promise<ApiCalendarEvent> {
    this.requireScopes(auth, ['calendar:write']);
    const parsed = parseOrThrow(updateCalendarEventSchema, input);
    const existing = await this.repo.getCalendarEventById(auth.userId, eventId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Calendar event not found.',
      });
    }

    const classes = await this.repo.listClasses(auth.userId);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    if (parsed.class_id && !classNames.has(parsed.class_id)) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Specified class_id was not found.',
      });
    }

    const nextTz = normalizeTimeZone(parsed.timezone || existing.timezone);
    const nextAllDay = parsed.all_day ?? existing.all_day;
    const nextStartDate = parsed.start_date ?? existing.start_date;
    const nextEndDate =
      parsed.end_date !== undefined ? parsed.end_date : existing.end_date;
    const nextStartTime = nextAllDay
      ? null
      : parsed.start_time !== undefined
        ? parsed.start_time
          ? parsed.start_time.length === 5
            ? `${parsed.start_time}:00`
            : parsed.start_time
          : null
        : existing.start_time;
    const nextEndTime = nextAllDay
      ? null
      : parsed.end_time !== undefined
        ? parsed.end_time
          ? parsed.end_time.length === 5
            ? `${parsed.end_time}:00`
            : parsed.end_time
          : null
        : existing.end_time;

    const patch: Partial<CalendarEventRecord> = {
      ...(parsed.class_id !== undefined ? { class_id: parsed.class_id } : {}),
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.description !== undefined
        ? { description: parsed.description }
        : {}),
      ...(parsed.personal_notes !== undefined
        ? { personal_notes: parsed.personal_notes }
        : {}),
      ...(parsed.event_type !== undefined ? { event_type: parsed.event_type } : {}),
      ...(parsed.location !== undefined ? { location: parsed.location } : {}),
      ...(parsed.color !== undefined ? { color: parsed.color } : {}),
      all_day: nextAllDay,
      start_date: nextStartDate,
      end_date: nextEndDate,
      start_time: nextStartTime,
      end_time: nextEndTime,
      timezone: nextTz,
      start_at: nextAllDay
        ? `${nextStartDate}T00:00:00.000Z`
        : localDateTimeToUtc(
            nextStartDate,
            nextStartTime || '09:00:00',
            nextTz
          ).utcIso,
      end_at: nextAllDay
        ? nextEndDate
          ? `${nextEndDate}T23:59:59.000Z`
          : null
        : nextEndTime
          ? localDateTimeToUtc(nextEndDate ?? nextStartDate, nextEndTime, nextTz)
              .utcIso
          : null,
    };

    const expectedVersion = ifMatchVersion ?? parsed.expected_version;
    const { record, conflict } = await this.repo.updateCalendarEvent(
      auth.userId,
      eventId,
      patch,
      {
        expectedVersion,
        actor: auth.credentialType === 'session' ? 'user' : 'integration',
        credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );

    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Calendar event was modified since your last read.',
        details: {
          current_version: record.version,
          current_resource: this.formatCalendarEvent(record, classNames),
        },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Calendar event not found.',
      });
    }

    const formatted = this.formatCalendarEvent(record, classNames);
    await this.logAndDispatchEvent(auth, {
      operation: 'calendar.event.updated',
      resourceType: 'calendar_event',
      resourceId: record.id,
      resourceTitle: record.title,
      summary: `${auth.integrationName} updated calendar event "${record.title}".`,
      webhookEvent: 'calendar.event.updated',
      webhookPayload: {
        id: formatted.id,
        title: formatted.title,
        start_date: formatted.start_date,
        version: formatted.version,
      },
    });
    return formatted;
  }

  async deleteCalendarEvent(
    auth: IntegrationAuthContext,
    eventId: string
  ): Promise<{ deleted: true; id: string }> {
    this.requireScopes(auth, ['calendar:delete']);
    const existing = await this.repo.getCalendarEventById(auth.userId, eventId);
    if (!existing) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Calendar event not found.',
      });
    }
    await this.repo.deleteCalendarEvent(auth.userId, eventId, {
      actor: auth.credentialType === 'session' ? 'user' : 'integration',
      credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
    });
    await this.logAndDispatchEvent(auth, {
      operation: 'calendar.event.deleted',
      resourceType: 'calendar_event',
      resourceId: eventId,
      resourceTitle: existing.title,
      summary: `${auth.integrationName} deleted calendar event "${existing.title}".`,
      webhookEvent: 'calendar.event.deleted',
      webhookPayload: { id: eventId, title: existing.title },
    });
    return { deleted: true, id: eventId };
  }

  // -------------------------------------------------------------------------
  // Grades (strictly personal & explicitly separated from official gradebooks)
  // -------------------------------------------------------------------------

  async getGradesSummary(auth: IntegrationAuthContext) {
    this.requireScopes(auth, ['grades:read']);
    const [classes, assessments] = await Promise.all([
      this.repo.listClasses(auth.userId),
      this.repo.listAssessments(auth.userId),
    ]);

    const personalClasses = classes.filter(
      (c) => c.user_id === auth.userId && !c.is_shared
    );
    const classNames = new Map(classes.map((c) => [c.id, c.name]));

    const classGrades = personalClasses.map((c) => ({
      class_id: c.id,
      class_name: c.name,
      grade: c.grade ?? null,
      target_grade: c.target_grade ?? null,
      grade_percentage: getClassGradePercentage(c.grade, c.grade_data) ?? null,
      grade_data: c.grade_data ?? null,
      version: c.version,
    }));

    const gradedAssessments = assessments
      .filter(
        (t) =>
          t.user_id === auth.userId &&
          (t.score !== null || t.grade !== null || t.max_score !== null)
      )
      .map((t) => ({
        assessment_id: t.id,
        class_id: t.class_id,
        class_name: classNames.get(t.class_id) ?? null,
        title: t.title,
        test_date: t.test_date,
        score: t.score,
        max_score: t.max_score,
        grade: t.grade,
        weight: t.weight,
        score_percentage: getScorePercentage(t.score, t.max_score) ?? null,
        version: t.version,
      }));

    return {
      disclaimer:
        'TaskTornado grades are self-tracked personal academic records and do not modify official school gradebooks (such as PowerSchool or Google Classroom).',
      classes: classGrades,
      assessments: gradedAssessments,
    };
  }

  async updateClassGrade(
    auth: IntegrationAuthContext,
    classId: string,
    input: unknown,
    ifMatchVersion?: number
  ) {
    this.requireScopes(auth, ['grades:write']);
    const parsed = parseOrThrow(updateClassGradeSchema, input);
    const existing = await this.repo.getClassById(auth.userId, classId);
    if (!existing || existing.user_id !== auth.userId || existing.is_shared) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Personal class record not found.',
      });
    }
    const { record, conflict } = await this.repo.updateClass(
      auth.userId,
      classId,
      {
        ...(parsed.grade !== undefined ? { grade: parsed.grade } : {}),
        ...(parsed.target_grade !== undefined
          ? { target_grade: parsed.target_grade }
          : {}),
      },
      ifMatchVersion ?? parsed.expected_version
    );
    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Class record was modified since your last read.',
        details: { current_version: record.version },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Class not found.',
      });
    }
    await this.logAndDispatchEvent(auth, {
      operation: 'grades.class.updated',
      resourceType: 'class',
      resourceId: record.id,
      resourceTitle: record.name,
      summary: `${auth.integrationName} updated personal grade tracking for "${record.name}".`,
    });
    return {
      disclaimer:
        'Updated personal TaskTornado grade record only; official school gradebooks are unaffected.',
      class_id: record.id,
      class_name: record.name,
      grade: record.grade ?? null,
      target_grade: record.target_grade ?? null,
      grade_percentage: getClassGradePercentage(record.grade, record.grade_data) ?? null,
      version: record.version,
    };
  }

  async updateAssessmentGrade(
    auth: IntegrationAuthContext,
    assessmentId: string,
    input: unknown,
    ifMatchVersion?: number
  ) {
    this.requireScopes(auth, ['grades:write']);
    const parsed = parseOrThrow(updateAssessmentGradeSchema, input);
    const existing = await this.repo.getAssessmentById(auth.userId, assessmentId);
    if (!existing || existing.user_id !== auth.userId) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Personal assessment record not found.',
      });
    }
    const { record, conflict } = await this.repo.updateAssessment(
      auth.userId,
      assessmentId,
      {
        ...(parsed.score !== undefined ? { score: parsed.score } : {}),
        ...(parsed.max_score !== undefined ? { max_score: parsed.max_score } : {}),
        ...(parsed.grade !== undefined ? { grade: parsed.grade } : {}),
        ...(parsed.weight !== undefined ? { weight: parsed.weight } : {}),
      },
      {
        expectedVersion: ifMatchVersion ?? parsed.expected_version,
        actor: 'integration',
        credentialId: auth.credentialType === 'session' ? null : auth.credentialId,
      }
    );
    if (conflict && record) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'Assessment was modified since your last read.',
        details: { current_version: record.version },
      });
    }
    if (!record) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Assessment not found.',
      });
    }
    await this.logAndDispatchEvent(auth, {
      operation: 'grades.assessment.updated',
      resourceType: 'assessment',
      resourceId: record.id,
      resourceTitle: record.title,
      summary: `${auth.integrationName} updated personal score for "${record.title}".`,
    });
    return {
      disclaimer:
        'Updated personal TaskTornado assessment score only; official school gradebooks are unaffected.',
      assessment_id: record.id,
      title: record.title,
      score: record.score,
      max_score: record.max_score,
      grade: record.grade,
      weight: record.weight,
      score_percentage: getScorePercentage(record.score, record.max_score) ?? null,
      version: record.version,
    };
  }

  // -------------------------------------------------------------------------
  // Reminders & Escalation Candidates
  // -------------------------------------------------------------------------

  async getReminderPreferences(auth: IntegrationAuthContext) {
    this.requireScopes(auth, ['reminders:read']);
    const prefs = await this.repo.getPreferences(auth.userId);
    return {
      timezone: prefs.timezone,
      reminder_preferences: prefs.reminder_preferences,
    };
  }

  async updateReminderPreferences(auth: IntegrationAuthContext, input: unknown) {
    this.requireScopes(auth, ['reminders:write']);
    const prefs = await this.updatePreferences(auth, input);
    return {
      timezone: prefs.timezone,
      reminder_preferences: prefs.reminder_preferences,
    };
  }

  async listReminders(
    auth: IntegrationAuthContext,
    options: { windowMinutes?: number } = {}
  ) {
    this.requireScopes(auth, ['reminders:read']);
    const windowMinutes = Math.min(43_200, Math.max(1, options.windowMinutes ?? 4320));
    const prefs = await this.repo.getPreferences(auth.userId);
    const tz = normalizeTimeZone(prefs.timezone);
    const now = this.now();
    const todayLocal = todayInTimeZone(tz, now);
    const tomorrowLocal = addLocalDays(todayLocal, 1);

    const [classes, rules, assignments, assessments] = await Promise.all([
      this.repo.listClasses(auth.userId),
      this.repo.listReminderRules(auth.userId),
      this.repo.listAssignments(auth.userId),
      this.repo.listAssessments(auth.userId),
    ]);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    const rulesByKey = new Map(
      rules.map((r) => [`${r.resource_type}:${r.resource_id}`, r])
    );

    const assignmentCandidates = assignments
      .filter((a) => !a.completed)
      .map((a) => this.formatAssignment(a, classNames, tz))
      .filter((a) => a.minutes_until_due <= windowMinutes)
      .map((a) => {
        const rule = rulesByKey.get(`assignment:${a.id}`);
        return {
          resource_type: 'assignment' as const,
          resource_id: a.id,
          title: a.title,
          class_id: a.class_id,
          class_name: a.class_name,
          due_date: a.due_date,
          due_time: a.due_time,
          due_timezone: a.due_timezone,
          effective_due_at: a.effective_due_at,
          minutes_until_due: a.minutes_until_due,
          urgency_bucket: a.urgency_bucket,
          delivery_mode:
            rule?.delivery_mode ?? prefs.reminder_preferences.delivery_mode,
          enabled: rule?.enabled ?? prefs.reminder_preferences.enabled,
          lead_minutes:
            rule?.lead_minutes ??
            prefs.reminder_preferences.assignment_lead_minutes,
        };
      })
      .sort((a, b) => a.minutes_until_due - b.minutes_until_due);

    const eveningAssessmentPrep = assessments
      .filter((t) => isAssessmentPending(t.status))
      .map((t) =>
        this.formatAssessment(
          t,
          classNames,
          tz,
          hasScope(auth.scopes, 'grades:read'),
          auth.userId
        )
      )
      .filter((t) => t.scheduled_date === tomorrowLocal)
      .map((t) => {
        const rule = rulesByKey.get(`assessment:${t.id}`);
        return {
          resource_type: 'assessment' as const,
          resource_id: t.id,
          title: t.title,
          assessment_type: t.assessment_type,
          class_id: t.class_id,
          class_name: t.class_name,
          scheduled_date: t.scheduled_date,
          scheduled_time: t.scheduled_time,
          scheduled_timezone: t.scheduled_timezone,
          topics: t.topics,
          study_materials: t.study_materials,
          review_guide_links: t.review_guide_links,
          preparation_status: t.preparation_status,
          notes: t.notes,
          personal_notes: t.personal_notes,
          evening_before_time:
            rule?.evening_before_time ??
            prefs.reminder_preferences.assessment_evening_before.local_time,
          delivery_mode:
            rule?.delivery_mode ?? prefs.reminder_preferences.delivery_mode,
          enabled:
            rule?.enabled ??
            (prefs.reminder_preferences.enabled &&
              prefs.reminder_preferences.assessment_evening_before.enabled),
        };
      });

    return {
      timezone: tz,
      delivery_mode: prefs.reminder_preferences.delivery_mode,
      preferences: prefs.reminder_preferences,
      custom_rules: rules,
      assignment_deadline_candidates: assignmentCandidates,
      evening_before_assessment_candidates: eveningAssessmentPrep,
    };
  }

  async upsertReminderRule(auth: IntegrationAuthContext, input: unknown) {
    this.requireScopes(auth, ['reminders:write']);
    const parsed = parseOrThrow(upsertReminderRuleSchema, input);
    const created = await this.repo.upsertReminderRule(auth.userId, {
      resource_type: parsed.resource_type,
      resource_id: parsed.resource_id,
      enabled: parsed.enabled,
      delivery_mode: parsed.delivery_mode,
      lead_minutes: parsed.lead_minutes ?? null,
      evening_before_time: parsed.evening_before_time ?? null,
      notes: parsed.notes ?? null,
    });
    return created;
  }

  async updateReminderRule(
    auth: IntegrationAuthContext,
    ruleId: string,
    input: unknown
  ): Promise<ReminderRuleRecord> {
    this.requireScopes(auth, ['reminders:write']);
    const parsed = parseOrThrow(updateReminderRuleSchema, input);
    const updated = await this.repo.updateReminderRule(auth.userId, ruleId, parsed);
    if (!updated) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Reminder rule not found.',
      });
    }
    return updated;
  }

  async deleteReminderRule(
    auth: IntegrationAuthContext,
    ruleId: string
  ): Promise<{ deleted: true; id: string }> {
    this.requireScopes(auth, ['reminders:write']);
    const ok = await this.repo.deleteReminderRule(auth.userId, ruleId);
    if (!ok) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Reminder rule not found.',
      });
    }
    return { deleted: true, id: ruleId };
  }

  // -------------------------------------------------------------------------
  // Incremental Sync (/api/v1/changes)
  // -------------------------------------------------------------------------

  async getChanges(
    auth: IntegrationAuthContext,
    query: {
      cursor?: string | null;
      since?: string | null;
      types?: string | null;
      limit?: string | number | null;
    } = {}
  ) {
    const allowedTypes: ChangeLogRecord['resource_type'][] = [];
    if (hasScope(auth.scopes, 'classes:read')) allowedTypes.push('class');
    if (hasScope(auth.scopes, 'assignments:read')) allowedTypes.push('assignment');
    if (hasScope(auth.scopes, 'assessments:read')) allowedTypes.push('assessment');
    if (hasScope(auth.scopes, 'calendar:read')) allowedTypes.push('calendar_event');
    if (hasScope(auth.scopes, 'profile:read')) allowedTypes.push('preferences');
    if (hasScope(auth.scopes, 'reminders:read')) allowedTypes.push('reminder');

    if (allowedTypes.length === 0) {
      throw new IntegrationError({
        status: 403,
        code: 'insufficient_scope',
        message: 'Requires at least one read scope to retrieve changes.',
        requiredScopes: ['assignments:read'],
      });
    }

    const limit = parseLimit(query.limit, 100, 500);
    let sinceSeq: number | undefined;
    if (query.cursor !== undefined && query.cursor !== null && query.cursor !== '') {
      const parsedSeq = Number(query.cursor);
      if (!Number.isInteger(parsedSeq) || parsedSeq < 0) {
        throw new IntegrationError({
          status: 400,
          code: 'validation_error',
          message: 'cursor must be a non-negative integer sequence cursor.',
        });
      }
      sinceSeq = parsedSeq;
    }

    let requestedTypes = allowedTypes;
    if (query.types) {
      const wanted = query.types
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as ChangeLogRecord['resource_type'][];
      requestedTypes = wanted.filter((t) => allowedTypes.includes(t));
      if (wanted.length > 0 && requestedTypes.length === 0) {
        return {
          changes: [],
          next_cursor: sinceSeq !== undefined ? String(sinceSeq) : '0',
          latest_cursor: '0',
          has_more: false,
        };
      }
    }

    const result = await this.repo.listChanges(auth.userId, {
      sinceSeq,
      sinceTimestamp: query.since ?? undefined,
      resourceTypes: requestedTypes,
      limit: limit + 1,
    });

    const hasMore = result.items.length > limit;
    const page = result.items.slice(0, limit);
    const nextCursor = page.length
      ? String(page[page.length - 1].seq)
      : sinceSeq !== undefined
        ? String(sinceSeq)
        : String(result.latestSeq);

    return {
      changes: page,
      next_cursor: nextCursor,
      latest_cursor: String(result.latestSeq),
      has_more: hasMore,
    };
  }

  // -------------------------------------------------------------------------
  // Webhooks
  // -------------------------------------------------------------------------

  private sanitizeWebhook(wh: WebhookRecord) {
    return {
      id: wh.id,
      name: wh.name,
      url: wh.url,
      events: wh.events,
      secret_prefix: wh.secret_prefix,
      enabled: wh.enabled,
      failure_count: wh.failure_count,
      last_triggered_at: wh.last_triggered_at,
      last_status_code: wh.last_status_code,
      created_at: wh.created_at,
      updated_at: wh.updated_at,
    };
  }

  async listWebhooks(auth: IntegrationAuthContext) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:read']);
    }
    const items = await this.repo.listWebhooks(auth.userId);
    return { items: items.map((w) => this.sanitizeWebhook(w)) };
  }

  async getWebhook(auth: IntegrationAuthContext, webhookId: string) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:read']);
    }
    const wh = await this.repo.getWebhookById(auth.userId, webhookId);
    if (!wh) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Webhook not found.',
      });
    }
    return this.sanitizeWebhook(wh);
  }

  async createWebhook(auth: IntegrationAuthContext, input: unknown) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:write']);
    }
    if (!hasWebhookEncryptionKey()) {
      throw new IntegrationError({
        status: 503,
        code: 'internal_error',
        message:
          'Webhook signing encryption is not configured on this server yet.',
      });
    }
    const parsed = parseOrThrow(createWebhookSchema, input);
    await validateWebhookUrl(parsed.url, {
      lookup: this.dnsLookup,
      skipDnsResolution: this.skipWebhookDnsResolution,
    });

    const { secret, prefix } = generateWebhookSecret();
    const pendingId = randomUUID();
    // Create placeholder then encrypt with deterministic userId:id AAD? Use a pre-generated ID or re-encrypt after create:
    const placeholderEncrypted = encryptWebhookSecret(secret, `${auth.userId}:pending`);
    const created = await this.repo.createWebhook(auth.userId, {
      credential_id:
        auth.credentialType === 'session' ? null : auth.credentialId,
      name: parsed.name,
      url: parsed.url,
      events: parsed.events,
      encrypted_secret: placeholderEncrypted,
      secret_prefix: prefix,
      enabled: parsed.enabled,
    });
    void pendingId;
    const boundEncrypted = encryptWebhookSecret(
      secret,
      `${auth.userId}:${created.id}`
    );
    const updated = await this.repo.updateWebhook(auth.userId, created.id, {
      encrypted_secret: boundEncrypted,
    });

    await this.logAndDispatchEvent(auth, {
      operation: 'webhook.created',
      resourceType: 'webhook',
      resourceId: created.id,
      resourceTitle: created.name,
      summary: `${auth.integrationName} registered webhook "${created.name}".`,
    });

    return {
      webhook: this.sanitizeWebhook(updated ?? created),
      signing_secret: secret,
    };
  }

  async updateWebhook(
    auth: IntegrationAuthContext,
    webhookId: string,
    input: unknown
  ) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:write']);
    }
    const parsed = parseOrThrow(updateWebhookSchema, input);
    if (parsed.url) {
      await validateWebhookUrl(parsed.url, {
        lookup: this.dnsLookup,
        skipDnsResolution: this.skipWebhookDnsResolution,
      });
    }
    const updated = await this.repo.updateWebhook(auth.userId, webhookId, parsed);
    if (!updated) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Webhook not found.',
      });
    }
    return this.sanitizeWebhook(updated);
  }

  async deleteWebhook(auth: IntegrationAuthContext, webhookId: string) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:write']);
    }
    const ok = await this.repo.deleteWebhook(auth.userId, webhookId);
    if (!ok) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Webhook not found.',
      });
    }
    return { deleted: true, id: webhookId };
  }

  async testWebhook(auth: IntegrationAuthContext, webhookId: string) {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:write']);
    }
    const wh = await this.repo.getWebhookById(auth.userId, webhookId);
    if (!wh) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Webhook not found.',
      });
    }
    const secret = decryptWebhookSecret(
      wh.encrypted_secret,
      `${auth.userId}:${wh.id}`
    );
    const eventId = randomUUID();
    const attempts = await deliverSignedWebhook({
      url: wh.url,
      secret,
      eventId,
      eventType: 'integration.webhook.test',
      payload: {
        webhook_id: wh.id,
        message: 'TaskTornado test webhook delivery.',
      },
      fetcher: this.fetcher,
      lookup: this.dnsLookup,
      skipDnsResolution: this.skipWebhookDnsResolution,
      maxAttempts: 1,
      timeoutMs: 5000,
    });
    const finalAttempt = attempts[0];
    await this.repo.recordWebhookDelivery({
      webhook_id: wh.id,
      user_id: auth.userId,
      event_id: eventId,
      event_type: 'integration.webhook.test',
      attempt: 1,
      status: finalAttempt.status,
      response_status: finalAttempt.response_status,
      duration_ms: finalAttempt.duration_ms,
      error_message: finalAttempt.error_message,
    });
    await this.repo.updateWebhook(auth.userId, wh.id, {
      last_triggered_at: this.now().toISOString(),
      last_status_code: finalAttempt.response_status,
    });
    return { event_id: eventId, result: finalAttempt };
  }

  async listWebhookDeliveries(
    auth: IntegrationAuthContext,
    webhookId: string
  ): Promise<{ items: WebhookDeliveryRecord[] }> {
    if (auth.credentialType !== 'session') {
      this.requireScopes(auth, ['webhooks:read']);
    }
    const wh = await this.repo.getWebhookById(auth.userId, webhookId);
    if (!wh) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Webhook not found.',
      });
    }
    const items = await this.repo.listWebhookDeliveries(auth.userId, webhookId, 50);
    return { items };
  }

  // -------------------------------------------------------------------------
  // First-Party Integration Management (Settings UI)
  // -------------------------------------------------------------------------

  private sanitizeCredential(c: IntegrationCredentialRecord) {
    const expired = Boolean(
      c.expires_at && new Date(c.expires_at).getTime() <= this.now().getTime()
    );
    const status = c.revoked_at ? 'revoked' : expired ? 'expired' : 'active';
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      credential_type: c.credential_type,
      oauth_client_id: c.oauth_client_id,
      token_prefix: c.token_prefix,
      scopes: c.scopes,
      preset: c.preset,
      status,
      expires_at: c.expires_at,
      revoked_at: c.revoked_at,
      last_used_at: c.last_used_at,
      created_at: c.created_at,
    };
  }

  async listIntegrationsOverview(userId: string) {
    await this.assertAccountEligible(userId);
    const [credentials, activity, prefs, webhooks] = await Promise.all([
      this.repo.listCredentials(userId),
      this.repo.listActivity(userId, { limit: 50 }),
      this.repo.getPreferences(userId),
      this.repo.listWebhooks(userId),
    ]);
    return {
      credentials: credentials.map((c) => this.sanitizeCredential(c)),
      activity,
      preferences: prefs,
      webhooks: webhooks.map((w) => this.sanitizeWebhook(w)),
      scopes: Object.values(SCOPE_DEFINITIONS),
      presets: Object.values(INTEGRATION_PRESETS),
    };
  }

  async createPersonalAccessToken(userId: string, input: unknown) {
    await this.assertAccountEligible(userId);
    const parsed = parseOrThrow(createPatSchema, input);
    const scopes =
      parsed.preset !== 'custom' && parsed.preset in INTEGRATION_PRESETS
        ? normalizeScopes(
            parsed.scopes.length
              ? parsed.scopes
              : INTEGRATION_PRESETS[parsed.preset].scopes
          )
        : normalizeScopes(parsed.scopes);

    if (scopes.length === 0) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Select at least one valid permission scope.',
      });
    }

    const generated = generatePersonalAccessToken();
    const expiresAt = parsed.expires_in_days
      ? new Date(
          this.now().getTime() + parsed.expires_in_days * 86_400_000
        ).toISOString()
      : null;

    const record = await this.repo.createCredential({
      user_id: userId,
      name: parsed.name,
      description: parsed.description ?? null,
      credential_type: 'pat',
      token_prefix: generated.prefix,
      token_hash: generated.hash,
      scopes,
      preset: parsed.preset as IntegrationPresetId,
      expires_at: expiresAt,
    });

    await this.repo.recordActivity({
      user_id: userId,
      credential_id: record.id,
      integration_name: record.name,
      channel: 'ui',
      operation: 'credential.created',
      resource_type: 'credential',
      resource_id: record.id,
      resource_title: record.name,
      summary: `Authorized integration "${record.name}" (${scopes.length} permissions).`,
      reversible: false,
      undo_payload: null,
    });

    return {
      credential: this.sanitizeCredential(record),
      access_token: generated.token,
    };
  }

  async revokeIntegrationCredential(userId: string, credentialId: string) {
    await this.assertAccountEligible(userId);
    const revoked = await this.repo.revokeCredential(userId, credentialId);
    if (!revoked) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Integration credential not found.',
      });
    }
    await this.repo.revokeRefreshTokensByCredential(credentialId);
    await this.repo.recordActivity({
      user_id: userId,
      credential_id: revoked.id,
      integration_name: revoked.name,
      channel: 'ui',
      operation: 'credential.revoked',
      resource_type: 'credential',
      resource_id: revoked.id,
      resource_title: revoked.name,
      summary: `Revoked access for "${revoked.name}".`,
      reversible: false,
      undo_payload: null,
    });
    return this.sanitizeCredential(revoked);
  }

  async listActivity(userId: string, credentialId?: string, limit = 50): Promise<ActivityLogRecord[]> {
    await this.assertAccountEligible(userId);
    return this.repo.listActivity(userId, { credentialId, limit });
  }

  async undoActivityEntry(userId: string, activityId: string) {
    await this.assertAccountEligible(userId);
    const entry = await this.repo.getActivityById(userId, activityId);
    if (!entry) {
      throw new IntegrationError({
        status: 404,
        code: 'not_found',
        message: 'Activity entry not found.',
      });
    }
    if (!entry.reversible || !entry.undo_payload) {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'This activity action cannot be undone.',
      });
    }
    if (entry.undone_at) {
      throw new IntegrationError({
        status: 409,
        code: 'version_conflict',
        message: 'This action has already been undone.',
      });
    }

    const payload = entry.undo_payload;
    const action = String(payload.action || '');
    if (action === 'delete_assignment' && typeof payload.assignment_id === 'string') {
      await this.repo.deleteAssignment(userId, payload.assignment_id, {
        actor: 'user',
      });
    } else if (
      action === 'restore_assignment' &&
      typeof payload.assignment_id === 'string' &&
      payload.previous &&
      typeof payload.previous === 'object'
    ) {
      await this.repo.updateAssignment(
        userId,
        payload.assignment_id,
        payload.previous as Partial<AssignmentRecord>,
        { actor: 'user' }
      );
    } else if (
      action === 'recreate_assignment' &&
      payload.record &&
      typeof payload.record === 'object'
    ) {
      const rec = payload.record as AssignmentRecord;
      await this.repo.createAssignment(
        userId,
        {
          class_id: rec.class_id,
          title: rec.title,
          description: rec.description,
          personal_notes: rec.personal_notes,
          due_date: rec.due_date,
          due_date_only: rec.due_date_only,
          due_date_local: rec.due_date_local,
          due_time_local: rec.due_time_local,
          due_timezone: rec.due_timezone,
          priority: rec.priority,
          assignment_type: rec.assignment_type,
          estimated_minutes: rec.estimated_minutes,
          completed: rec.completed,
          completed_at: rec.completed_at,
          pinned: rec.pinned,
          links: rec.links || [],
          subtasks: rec.subtasks || [],
          source_provider: rec.source_provider,
          external_id: rec.external_id,
          external_account_id: rec.external_account_id,
          external_course_id: rec.external_course_id,
          external_url: rec.external_url,
          last_synced_at: rec.last_synced_at,
          external_updated_at: rec.external_updated_at,
          sync_status: rec.sync_status,
          external_submission_status: rec.external_submission_status,
        },
        { actor: 'user' }
      );
    } else if (
      action === 'delete_assessment' &&
      typeof payload.assessment_id === 'string'
    ) {
      await this.repo.deleteAssessment(userId, payload.assessment_id, {
        actor: 'user',
      });
    } else if (
      action === 'delete_calendar_event' &&
      typeof payload.event_id === 'string'
    ) {
      await this.repo.deleteCalendarEvent(userId, payload.event_id, {
        actor: 'user',
      });
    } else if (action === 'delete_class' && typeof payload.class_id === 'string') {
      await this.repo.deleteClass(userId, payload.class_id);
    } else if (
      action === 'restore_class' &&
      typeof payload.class_id === 'string' &&
      payload.previous &&
      typeof payload.previous === 'object'
    ) {
      await this.repo.updateClass(
        userId,
        payload.class_id,
        payload.previous as Partial<ClassRecord>
      );
    } else {
      throw new IntegrationError({
        status: 400,
        code: 'validation_error',
        message: 'Unsupported undo operation.',
      });
    }

    await this.repo.markActivityUndone(userId, activityId);
    return { undone: true, id: activityId };
  }

  // -------------------------------------------------------------------------
  // OAuth 2.1 + PKCE (S256) + Dynamic Client Registration (RFC 7591)
  // -------------------------------------------------------------------------

  private validateRedirectUri(rawUri: string): string {
    let parsed: URL;
    try {
      parsed = new URL(rawUri);
    } catch {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: `Invalid redirect_uri: ${rawUri}`,
      });
    }
    if (parsed.hash) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'redirect_uri must not contain a fragment.',
      });
    }
    const isLoopback =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]');
    if (parsed.protocol !== 'https:' && !isLoopback) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'redirect_uri must use https:// (or http://localhost for local tools).',
      });
    }
    return parsed.toString();
  }

  async registerOAuthClient(input: unknown) {
    const parsed = parseOrThrow(registerOAuthClientSchema, input);
    const validatedUris = parsed.redirect_uris.map((uri) =>
      this.validateRedirectUri(uri)
    );
    const clientId = `tt_client_${randomUUID().replace(/-/g, '')}`;
    const scopes = parsed.scope
      ? parseScopeString(parsed.scope)
      : [...INTEGRATION_PRESETS.academic_assistant.scopes];

    const record = await this.repo.createOAuthClient({
      client_id: clientId,
      client_name: parsed.client_name,
      client_uri: parsed.client_uri ?? null,
      redirect_uris: validatedUris,
      grant_types: parsed.grant_types ?? ['authorization_code', 'refresh_token'],
      response_types: parsed.response_types ?? ['code'],
      token_endpoint_auth_method: parsed.token_endpoint_auth_method ?? 'none',
      client_secret_hash: null,
      scope: scopes.join(' '),
      is_dynamic: true,
    });

    return {
      client_id: record.client_id,
      client_name: record.client_name,
      client_uri: record.client_uri,
      redirect_uris: record.redirect_uris,
      grant_types: record.grant_types,
      response_types: record.response_types,
      token_endpoint_auth_method: record.token_endpoint_auth_method,
      scope: record.scope,
      client_id_issued_at: Math.floor(
        new Date(record.created_at).getTime() / 1000
      ),
    };
  }

  async validateClientRedirectUri(
    clientId: string,
    redirectUri: string
  ): Promise<OAuthClientRecord> {
    const client = await this.repo.getOAuthClient(clientId);
    if (!client) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_client',
        message: 'Unknown OAuth client_id.',
      });
    }
    if (!client.redirect_uris.includes(redirectUri)) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'redirect_uri does not match registered client redirect URIs.',
      });
    }
    return client;
  }

  async validateAuthorizationRequest(params: {
    client_id: string;
    redirect_uri: string;
    response_type: string;
    scope?: string | null;
    code_challenge: string;
    code_challenge_method?: string | null;
    resource?: string | null;
  }) {
    const client = await this.validateClientRedirectUri(
      params.client_id,
      params.redirect_uri
    );
    if (params.response_type !== 'code') {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'Only response_type=code is supported.',
      });
    }
    if (
      !params.code_challenge ||
      (params.code_challenge_method && params.code_challenge_method !== 'S256')
    ) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'PKCE code_challenge with code_challenge_method=S256 is required.',
      });
    }
    const requestedScopes = params.scope
      ? parseScopeString(params.scope)
      : parseScopeString(client.scope);
    if (requestedScopes.length === 0) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_request',
        message: 'At least one valid TaskTornado scope must be requested.',
      });
    }

    return {
      client,
      scopes: requestedScopes,
      resource: params.resource ?? null,
    };
  }

  async createAuthorizationCode(
    userId: string,
    params: {
      client_id: string;
      redirect_uri: string;
      response_type: string;
      scopes: IntegrationScope[];
      code_challenge: string;
      code_challenge_method?: string;
      resource?: string | null;
    }
  ): Promise<string> {
    await this.assertAccountEligible(userId);
    const validated = await this.validateAuthorizationRequest({
      client_id: params.client_id,
      redirect_uri: params.redirect_uri,
      response_type: params.response_type,
      scope: params.scopes.join(' '),
      code_challenge: params.code_challenge,
      code_challenge_method: params.code_challenge_method ?? 'S256',
      resource: params.resource,
    });

    const code = generateOAuthToken('code');
    await this.repo.createAuthorizationCode({
      code_hash: code.hash,
      client_id: validated.client.client_id,
      user_id: userId,
      redirect_uri: params.redirect_uri,
      scopes: validated.scopes,
      code_challenge: params.code_challenge,
      code_challenge_method: 'S256',
      resource: validated.resource,
      expires_at: new Date(
        this.now().getTime() + OAUTH_CODE_TTL_SECONDS * 1000
      ).toISOString(),
    });
    return code.token;
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    client_id: string;
    redirect_uri: string;
    code_verifier: string;
    resource?: string | null;
  }) {
    const client = await this.repo.getOAuthClient(params.client_id);
    if (!client) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_client',
        message: 'Unknown OAuth client_id.',
      });
    }

    const codeRecord = await this.repo.consumeAuthorizationCode(
      hashToken(params.code)
    );
    if (!codeRecord) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Authorization code is invalid or has already been used.',
      });
    }
    if (
      codeRecord.client_id !== params.client_id ||
      codeRecord.redirect_uri !== params.redirect_uri
    ) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Authorization code binding mismatch.',
      });
    }
    if (new Date(codeRecord.expires_at).getTime() <= this.now().getTime()) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Authorization code has expired.',
      });
    }
    if (
      codeRecord.resource &&
      params.resource &&
      codeRecord.resource !== params.resource
    ) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Resource indicator mismatch.',
      });
    }
    if (!verifyPkceS256(params.code_verifier, codeRecord.code_challenge)) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'PKCE code_verifier verification failed.',
      });
    }

    await this.assertAccountEligible(codeRecord.user_id);

    const access = generateOAuthToken('access');
    const refresh = generateOAuthToken('refresh');
    const accessExpiresAt = new Date(
      this.now().getTime() + OAUTH_ACCESS_TTL_SECONDS * 1000
    ).toISOString();
    const refreshExpiresAt = new Date(
      this.now().getTime() + OAUTH_REFRESH_TTL_DAYS * 86_400_000
    ).toISOString();

    const credential = await this.repo.createCredential({
      user_id: codeRecord.user_id,
      name: client.client_name,
      description: `OAuth 2.1 client (${client.client_id})`,
      credential_type: 'oauth',
      oauth_client_id: client.client_id,
      token_prefix: access.prefix,
      token_hash: access.hash,
      scopes: codeRecord.scopes,
      preset: 'custom',
      resource_audience: codeRecord.resource ?? params.resource ?? null,
      expires_at: accessExpiresAt,
    });

    await this.repo.createRefreshToken({
      token_hash: refresh.hash,
      credential_id: credential.id,
      client_id: client.client_id,
      user_id: codeRecord.user_id,
      scopes: codeRecord.scopes,
      resource: codeRecord.resource ?? params.resource ?? null,
      expires_at: refreshExpiresAt,
    });

    await this.repo.recordActivity({
      user_id: codeRecord.user_id,
      credential_id: credential.id,
      integration_name: client.client_name,
      channel: 'oauth',
      operation: 'oauth.authorized',
      resource_type: 'credential',
      resource_id: credential.id,
      resource_title: client.client_name,
      summary: `Authorized OAuth client "${client.client_name}" via PKCE.`,
      reversible: false,
      undo_payload: null,
    });

    return {
      access_token: access.token,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TTL_SECONDS,
      refresh_token: refresh.token,
      scope: codeRecord.scopes.join(' '),
    };
  }

  async refreshOAuthToken(params: {
    refresh_token: string;
    client_id: string;
    resource?: string | null;
  }) {
    const existingRefresh = await this.repo.findRefreshTokenByHash(
      hashToken(params.refresh_token)
    );
    if (!existingRefresh) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Invalid refresh token.',
      });
    }
    if (existingRefresh.client_id !== params.client_id) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Refresh token does not belong to this client.',
      });
    }
    // Refresh token reuse detection: revoke the entire credential chain.
    if (existingRefresh.rotated_at || existingRefresh.revoked_at) {
      await this.repo.revokeCredential(
        existingRefresh.user_id,
        existingRefresh.credential_id
      );
      await this.repo.revokeRefreshTokensByCredential(
        existingRefresh.credential_id
      );
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message:
          'Refresh token reuse detected. Integration session has been revoked for safety.',
      });
    }
    if (
      new Date(existingRefresh.expires_at).getTime() <= this.now().getTime()
    ) {
      throw new IntegrationError({
        status: 400,
        code: 'invalid_grant',
        message: 'Refresh token has expired.',
      });
    }

    await this.assertAccountEligible(existingRefresh.user_id);

    await this.repo.markRefreshTokenRotated(existingRefresh.id);
    const nextAccess = generateOAuthToken('access');
    const nextRefresh = generateOAuthToken('refresh');
    const accessExpiresAt = new Date(
      this.now().getTime() + OAUTH_ACCESS_TTL_SECONDS * 1000
    ).toISOString();
    const refreshExpiresAt = new Date(
      this.now().getTime() + OAUTH_REFRESH_TTL_DAYS * 86_400_000
    ).toISOString();

    await this.repo.updateCredentialTokenHash(
      existingRefresh.credential_id,
      nextAccess.prefix,
      nextAccess.hash,
      accessExpiresAt
    );

    await this.repo.createRefreshToken({
      token_hash: nextRefresh.hash,
      credential_id: existingRefresh.credential_id,
      client_id: existingRefresh.client_id,
      user_id: existingRefresh.user_id,
      scopes: existingRefresh.scopes,
      resource: existingRefresh.resource ?? params.resource ?? null,
      expires_at: refreshExpiresAt,
    });

    return {
      access_token: nextAccess.token,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TTL_SECONDS,
      refresh_token: nextRefresh.token,
      scope: existingRefresh.scopes.join(' '),
    };
  }

  async revokeOAuthToken(rawToken: string): Promise<{ revoked: true }> {
    const tokenHash = hashToken(rawToken);
    const cred = await this.repo.findCredentialByTokenHash(tokenHash);
    if (cred && verifyTokenHash(rawToken, cred.token_hash)) {
      await this.repo.revokeCredential(cred.user_id, cred.id);
      await this.repo.revokeRefreshTokensByCredential(cred.id);
      return { revoked: true };
    }
    const refresh = await this.repo.findRefreshTokenByHash(tokenHash);
    if (refresh) {
      await this.repo.revokeCredential(refresh.user_id, refresh.credential_id);
      await this.repo.revokeRefreshTokensByCredential(refresh.credential_id);
    }
    return { revoked: true };
  }
}

export { isIntegrationError, INTEGRATION_SCOPES, INTEGRATION_PRESETS, SCOPE_DEFINITIONS };
