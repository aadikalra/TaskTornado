import { z } from 'zod';

// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { INTEGRATION_SCOPES } from './scopes.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { isValidTimeZone } from './timezone.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { WEBHOOK_EVENT_TYPES } from './webhook-security.ts';

const safeUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Must be a valid http(s) URL.');

const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((tz) => isValidTimeZone(tz), 'Invalid IANA timezone identifier.');

const timeStringSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must be HH:MM or HH:MM:SS.');

const dateStringSchema = z.iso.date();

const prioritySchema = z.enum(['low', 'medium', 'high']);

const assignmentTypeSchema = z.enum([
  'homework',
  'reading',
  'worksheet',
  'project',
  'lab',
  'essay',
  'problem_set',
  'practice',
  'other',
]);

const assessmentTypeSchema = z.enum([
  'ALPHA',
  'BETA',
  'exam',
  'quiz',
  'midterm',
  'final',
  'project',
  'presentation',
]);

const preparationStatusSchema = z.enum([
  'not_started',
  'reviewing',
  'practicing',
  'ready',
  'completed',
]);

const assessmentImportanceSchema = z.enum(['low', 'medium', 'high', 'critical']);
const dateConfidenceSchema = z.enum(['confirmed', 'tentative']);

const externalSubmissionStatusSchema = z.enum([
  'unknown',
  'not_submitted',
  'turned_in',
  'returned',
  'reclaimed',
]);

const homeworkLinkInputSchema = z.strictObject({
  id: z.string().trim().min(1).max(64).optional(),
  url: safeUrlSchema,
  title: z.string().trim().max(200).optional(),
});

const homeworkSubtaskInputSchema = z.strictObject({
  id: z.string().trim().min(1).max(64).optional(),
  title: z.string().trim().min(1).max(200),
  completed: z.boolean().default(false),
});

const studyMaterialInputSchema = z.union([
  safeUrlSchema,
  z.strictObject({
    url: safeUrlSchema,
    title: z.string().trim().max(200).optional(),
  }),
]);

export const createClassSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  color: z.string().trim().max(32).nullable().optional(),
  icon: z.string().trim().max(64).nullable().optional(),
  source_provider: z.string().trim().min(1).max(64).optional(),
  external_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_url: safeUrlSchema.nullable().optional(),
});

export const updateClassSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    color: z.string().trim().max(32).nullable().optional(),
    icon: z.string().trim().max(64).nullable().optional(),
    source_provider: z.string().trim().min(1).max(64).optional(),
    external_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_url: safeUrlSchema.nullable().optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) =>
      Object.keys(obj).some((key) => key !== 'expected_version'),
    'Provide at least one class field to update.'
  );

export const createAssignmentSchema = z
  .strictObject({
    class_id: z.uuid(),
    title: z.string().trim().min(1).max(200),
    description: z.string().max(20_000).nullable().optional(),
    personal_notes: z.string().max(20_000).nullable().optional(),
    due_date: z.string().trim().min(4).max(64).optional(),
    due_time: timeStringSchema.nullable().optional(),
    due_at: z.string().trim().min(10).max(64).optional(),
    due_timezone: timeZoneSchema.optional(),
    due_date_only: z.boolean().optional(),
    priority: prioritySchema.default('medium'),
    assignment_type: assignmentTypeSchema.default('homework'),
    estimated_minutes: z.number().int().min(0).max(10080).nullable().optional(),
    completed: z.boolean().default(false),
    pinned: z.boolean().default(false),
    links: z.array(homeworkLinkInputSchema).max(50).optional(),
    subtasks: z.array(homeworkSubtaskInputSchema).max(100).optional(),
    source_provider: z.string().trim().min(1).max(64).default('manual'),
    external_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_course_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_url: safeUrlSchema.nullable().optional(),
    external_updated_at: z.string().trim().max(64).nullable().optional(),
    external_submission_status: externalSubmissionStatusSchema
      .default('unknown')
      .optional(),
  })
  .refine(
    (data) => Boolean(data.due_date || data.due_at),
    'Provide either due_date (YYYY-MM-DD or ISO-8601) or due_at.'
  );

export const updateAssignmentSchema = z
  .strictObject({
    class_id: z.uuid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(20_000).nullable().optional(),
    personal_notes: z.string().max(20_000).nullable().optional(),
    due_date: z.string().trim().min(4).max(64).optional(),
    due_time: timeStringSchema.nullable().optional(),
    due_at: z.string().trim().min(10).max(64).optional(),
    due_timezone: timeZoneSchema.optional(),
    due_date_only: z.boolean().optional(),
    priority: prioritySchema.optional(),
    assignment_type: assignmentTypeSchema.optional(),
    estimated_minutes: z.number().int().min(0).max(10080).nullable().optional(),
    completed: z.boolean().optional(),
    pinned: z.boolean().optional(),
    links: z.array(homeworkLinkInputSchema).max(50).optional(),
    subtasks: z.array(homeworkSubtaskInputSchema).max(100).optional(),
    external_url: safeUrlSchema.nullable().optional(),
    external_updated_at: z.string().trim().max(64).nullable().optional(),
    external_submission_status: externalSubmissionStatusSchema.optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) =>
      Object.keys(obj).some((key) => key !== 'expected_version'),
    'Provide at least one assignment field to update.'
  );

export const upsertExternalAssignmentSchema = z
  .strictObject({
    source_provider: z.string().trim().min(1).max(64),
    external_id: z.string().trim().min(1).max(255),
    external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_course_id: z.string().trim().min(1).max(255).nullable().optional(),
    external_url: safeUrlSchema.nullable().optional(),
    external_updated_at: z.string().trim().max(64).nullable().optional(),
    class_id: z.uuid().optional(),
    class_name: z.string().trim().min(1).max(120).optional(),
    auto_create_class: z.boolean().default(false).optional(),
    title: z.string().trim().min(1).max(200),
    description: z.string().max(20_000).nullable().optional(),
    due_date: z.string().trim().min(4).max(64).optional(),
    due_time: timeStringSchema.nullable().optional(),
    due_at: z.string().trim().min(10).max(64).optional(),
    due_timezone: timeZoneSchema.optional(),
    due_date_only: z.boolean().optional(),
    priority: prioritySchema.optional(),
    assignment_type: assignmentTypeSchema.optional(),
    estimated_minutes: z.number().int().min(0).max(10080).nullable().optional(),
    completed: z.boolean().optional(),
    external_submission_status: externalSubmissionStatusSchema.optional(),
    links: z.array(homeworkLinkInputSchema).max(50).optional(),
    expected_version: z.number().int().positive().optional(),
    conflict_policy: z
      .enum(['preserve_personal_fields', 'fail_on_user_edit'])
      .default('preserve_personal_fields')
      .optional(),
  })
  .refine(
    (data) => Boolean(data.due_date || data.due_at),
    'Provide either due_date or due_at.'
  );

export const assignmentStateActionSchema = z.strictObject({
  external_submission_status: externalSubmissionStatusSchema.optional(),
  expected_version: z.number().int().positive().optional(),
});

export const createAssessmentSchema = z.strictObject({
  class_id: z.uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).nullable().optional(),
  assessment_type: assessmentTypeSchema.default('exam'),
  scheduled_date: dateStringSchema,
  scheduled_time: timeStringSchema.nullable().optional(),
  scheduled_timezone: timeZoneSchema.optional(),
  all_day: z.boolean().optional(),
  duration_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  topics: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
  study_materials: z.array(studyMaterialInputSchema).max(50).optional(),
  review_guide_links: z.array(studyMaterialInputSchema).max(50).optional(),
  preparation_status: preparationStatusSchema.default('not_started'),
  importance: assessmentImportanceSchema.default('medium'),
  date_confidence: dateConfidenceSchema.default('confirmed'),
  status: z
    .enum([
      'upcoming',
      'preparing',
      'taken',
      'completed',
      'postponed',
      'cancelled',
    ])
    .default('upcoming'),
  priority: prioritySchema.default('medium'),
  notes: z.string().max(20_000).nullable().optional(),
  personal_notes: z.string().max(20_000).nullable().optional(),
  source_provider: z.string().trim().min(1).max(64).default('manual'),
  external_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_course_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_url: safeUrlSchema.nullable().optional(),
});

export const updateAssessmentSchema = z
  .strictObject({
    class_id: z.uuid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(20_000).nullable().optional(),
    assessment_type: assessmentTypeSchema.optional(),
    scheduled_date: dateStringSchema.optional(),
    scheduled_time: timeStringSchema.nullable().optional(),
    scheduled_timezone: timeZoneSchema.optional(),
    all_day: z.boolean().optional(),
    duration_minutes: z.number().int().min(1).max(1440).nullable().optional(),
    location: z.string().trim().max(200).nullable().optional(),
    topics: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
    study_materials: z.array(studyMaterialInputSchema).max(50).optional(),
    review_guide_links: z.array(studyMaterialInputSchema).max(50).optional(),
    preparation_status: preparationStatusSchema.optional(),
    importance: assessmentImportanceSchema.optional(),
    date_confidence: dateConfidenceSchema.optional(),
    status: z
      .enum([
        'upcoming',
        'preparing',
        'taken',
        'completed',
        'postponed',
        'cancelled',
      ])
      .optional(),
    priority: prioritySchema.optional(),
    notes: z.string().max(20_000).nullable().optional(),
    personal_notes: z.string().max(20_000).nullable().optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) =>
      Object.keys(obj).some((key) => key !== 'expected_version'),
    'Provide at least one assessment field to update.'
  );

export const createCalendarEventSchema = z.strictObject({
  class_id: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10_000).nullable().optional(),
  personal_notes: z.string().max(10_000).nullable().optional(),
  event_type: z
    .enum([
      'study_session',
      'class_event',
      'deadline',
      'exam_prep',
      'personal',
      'school_event',
      'other',
    ])
    .default('study_session'),
  location: z.string().trim().max(200).nullable().optional(),
  color: z.string().trim().max(32).nullable().optional(),
  all_day: z.boolean().default(false),
  start_date: dateStringSchema,
  end_date: dateStringSchema.nullable().optional(),
  start_time: timeStringSchema.nullable().optional(),
  end_time: timeStringSchema.nullable().optional(),
  timezone: timeZoneSchema.optional(),
  source_provider: z.string().trim().min(1).max(64).default('manual'),
  external_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_account_id: z.string().trim().min(1).max(255).nullable().optional(),
  external_url: safeUrlSchema.nullable().optional(),
});

export const updateCalendarEventSchema = z
  .strictObject({
    class_id: z.uuid().nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).nullable().optional(),
    personal_notes: z.string().max(10_000).nullable().optional(),
    event_type: z
      .enum([
        'study_session',
        'class_event',
        'deadline',
        'exam_prep',
        'personal',
        'school_event',
        'other',
      ])
      .optional(),
    location: z.string().trim().max(200).nullable().optional(),
    color: z.string().trim().max(32).nullable().optional(),
    all_day: z.boolean().optional(),
    start_date: dateStringSchema.optional(),
    end_date: dateStringSchema.nullable().optional(),
    start_time: timeStringSchema.nullable().optional(),
    end_time: timeStringSchema.nullable().optional(),
    timezone: timeZoneSchema.optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) =>
      Object.keys(obj).some((key) => key !== 'expected_version'),
    'Provide at least one calendar event field to update.'
  );

export const updateClassGradeSchema = z
  .strictObject({
    grade: z.number().min(0).max(200).nullable().optional(),
    target_grade: z.string().trim().max(16).nullable().optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) => obj.grade !== undefined || obj.target_grade !== undefined,
    'Provide grade or target_grade.'
  );

export const updateAssessmentGradeSchema = z
  .strictObject({
    score: z.number().min(0).max(100_000).nullable().optional(),
    max_score: z.number().positive().max(100_000).nullable().optional(),
    grade: z.string().trim().max(16).nullable().optional(),
    weight: z.number().min(0).max(100).nullable().optional(),
    expected_version: z.number().int().positive().optional(),
  })
  .refine(
    (obj) =>
      obj.score !== undefined ||
      obj.max_score !== undefined ||
      obj.grade !== undefined ||
      obj.weight !== undefined,
    'Provide at least one personal grade field.'
  );

const reminderPreferencesPatchSchema = z.strictObject({
  enabled: z.boolean().optional(),
  delivery_mode: z.enum(['external_agent', 'in_app', 'both']).optional(),
  assignment_lead_minutes: z
    .array(z.number().int().min(1).max(43_200))
    .max(20)
    .optional(),
  assessment_evening_before: z
    .strictObject({
      enabled: z.boolean().optional(),
      local_time: timeStringSchema.optional(),
    })
    .optional(),
  assessment_lead_days: z.array(z.number().int().min(0).max(60)).max(15).optional(),
  quiet_hours: z
    .strictObject({
      enabled: z.boolean().optional(),
      start: timeStringSchema.optional(),
      end: timeStringSchema.optional(),
    })
    .optional(),
});

export const updatePreferencesSchema = z
  .strictObject({
    timezone: timeZoneSchema.optional(),
    week_starts_on: z.number().int().min(0).max(6).optional(),
    date_format: z.string().trim().min(1).max(32).optional(),
    time_format: z.enum(['12h', '24h']).optional(),
    reminder_preferences: reminderPreferencesPatchSchema.optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one preference.');

export const upsertReminderRuleSchema = z.strictObject({
  resource_type: z.enum(['assignment', 'assessment', 'calendar_event']),
  resource_id: z.uuid(),
  enabled: z.boolean().default(true),
  delivery_mode: z.enum(['external_agent', 'in_app', 'both']).default('external_agent'),
  lead_minutes: z.array(z.number().int().min(1).max(43_200)).max(20).nullable().optional(),
  evening_before_time: timeStringSchema.nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const updateReminderRuleSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    delivery_mode: z.enum(['external_agent', 'in_app', 'both']).optional(),
    lead_minutes: z.array(z.number().int().min(1).max(43_200)).max(20).nullable().optional(),
    evening_before_time: timeStringSchema.nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one reminder field.');

export const createWebhookSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().min(8).max(2048),
  events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1).max(20),
  enabled: z.boolean().default(true),
});

export const updateWebhookSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    url: z.string().trim().min(8).max(2048).optional(),
    events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1).max(20).optional(),
    enabled: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one webhook field.');

export const createPatSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional(),
  preset: z
    .enum(['read_only', 'academic_assistant', 'assignment_sync', 'custom'])
    .default('academic_assistant'),
  scopes: z.array(z.enum(INTEGRATION_SCOPES)).min(1).max(25),
  expires_in_days: z.number().int().min(1).max(3650).nullable().optional(),
});

export const registerOAuthClientSchema = z.strictObject({
  client_name: z.string().trim().min(1).max(120),
  client_uri: safeUrlSchema.optional(),
  redirect_uris: z.array(z.string().trim().min(1).max(2048)).min(1).max(10),
  grant_types: z
    .array(z.enum(['authorization_code', 'refresh_token']))
    .default(['authorization_code', 'refresh_token'])
    .optional(),
  response_types: z.array(z.literal('code')).default(['code']).optional(),
  token_endpoint_auth_method: z
    .enum(['none', 'client_secret_post', 'client_secret_basic'])
    .default('none')
    .optional(),
  scope: z.string().trim().max(1000).optional(),
});
