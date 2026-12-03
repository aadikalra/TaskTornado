// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { isIntegrationError } from '../integrations/errors.ts';
// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { hasAllScopes, hasAnyScope, type IntegrationScope } from '../integrations/scopes.ts';
import type { IntegrationService } from '../integrations/service';
import type { IntegrationAuthContext } from '../integrations/types';

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

export type McpToolAnnotations = {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
};

export interface McpToolDefinition {
  name: string;
  description: string;
  requiredScopes?: IntegrationScope[];
  anyOfScopes?: IntegrationScope[];
  annotations: McpToolAnnotations;
  inputSchema: Record<string, unknown>;
  execute: (
    service: IntegrationService,
    auth: IntegrationAuthContext,
    args: Record<string, unknown>
  ) => Promise<unknown>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuidArg(args: Record<string, unknown>, key: string): string {
  const val = args[key];
  if (typeof val !== 'string' || !UUID_REGEX.test(val)) {
    throw new Error(`${key} must be a valid UUID.`);
  }
  return val;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_capabilities',
    description:
      'Discover TaskTornado API capabilities, supported scopes, timezone defaults, and active credential permissions.',
    annotations: {
      title: 'Get TaskTornado Capabilities',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: (service, auth) => service.getCapabilities(auth),
  },
  {
    name: 'get_academic_overview',
    description:
      'Retrieve a consolidated academic snapshot including classes, incomplete assignments, urgency escalation buckets, upcoming assessments, tomorrow assessments, calendar events, and latest sync cursor.',
    anyOfScopes: [
      'classes:read',
      'assignments:read',
      'assessments:read',
      'calendar:read',
    ],
    annotations: {
      title: 'Get Academic Overview',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        days_ahead: {
          type: 'integer',
          minimum: 1,
          maximum: 90,
          description: 'Number of days ahead to include (default 14).',
        },
        include_completed: {
          type: 'boolean',
          description: 'Include up to 25 recently completed assignments.',
        },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.getOverview(auth, {
        daysAhead:
          typeof args.days_ahead === 'number' ? args.days_ahead : undefined,
        includeCompleted: Boolean(args.include_completed),
      }),
  },
  {
    name: 'get_preferences',
    description:
      'Read the student account timezone (IANA), date/time formatting preferences, and reminder schedule preferences.',
    anyOfScopes: ['profile:read', 'reminders:read'],
    annotations: {
      title: 'Get User Preferences',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: (service, auth) => service.getPreferences(auth),
  },
  {
    name: 'list_classes',
    description:
      'List enrolled and collaborative TaskTornado classes with stable IDs and external course mapping metadata.',
    requiredScopes: ['classes:read'],
    annotations: {
      title: 'List Classes',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listClasses(auth, {
        cursor: typeof args.cursor === 'string' ? args.cursor : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
  {
    name: 'create_class',
    description:
      'Create a new class (or link an external course). Side effect: persists a new class record in TaskTornado.',
    requiredScopes: ['classes:write'],
    annotations: {
      title: 'Create Class',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120 },
        color: { type: 'string' },
        icon: { type: 'string' },
        source_provider: { type: 'string' },
        external_id: { type: 'string' },
        external_account_id: { type: 'string' },
        external_url: { type: 'string' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => service.createClass(auth, args),
  },
  {
    name: 'list_assignments',
    description:
      'List and filter homework assignments by class, completion status, priority, type, source provider, date range, or search text.',
    requiredScopes: ['assignments:read'],
    annotations: {
      title: 'List Assignments',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        class_id: { type: 'string', format: 'uuid' },
        completed: { type: 'boolean' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        assignment_type: { type: 'string' },
        source: { type: 'string' },
        due_after: { type: 'string', description: 'YYYY-MM-DD' },
        due_before: { type: 'string', description: 'YYYY-MM-DD' },
        search: { type: 'string' },
        cursor: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listAssignments(auth, {
        class_id: typeof args.class_id === 'string' ? args.class_id : undefined,
        completed:
          typeof args.completed === 'boolean' ? args.completed : undefined,
        priority: typeof args.priority === 'string' ? args.priority : undefined,
        assignment_type:
          typeof args.assignment_type === 'string'
            ? args.assignment_type
            : undefined,
        source: typeof args.source === 'string' ? args.source : undefined,
        due_after: typeof args.due_after === 'string' ? args.due_after : undefined,
        due_before:
          typeof args.due_before === 'string' ? args.due_before : undefined,
        search: typeof args.search === 'string' ? args.search : undefined,
        cursor: typeof args.cursor === 'string' ? args.cursor : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
  {
    name: 'get_assignment',
    description:
      'Retrieve full details, personal notes, subtasks, external sync metadata, and version for a single assignment.',
    requiredScopes: ['assignments:read'],
    annotations: {
      title: 'Get Assignment',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assignment_id'],
      properties: {
        assignment_id: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.getAssignment(auth, requireUuidArg(args, 'assignment_id')),
  },
  {
    name: 'list_upcoming_deadlines',
    description:
      'Retrieve incomplete assignments due within a specified number of minutes (e.g., 4320 for 72h, 1440 for 24h, 60 for 1h, 5 for 5m) for deadline escalation.',
    requiredScopes: ['assignments:read'],
    annotations: {
      title: 'List Upcoming Deadlines',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        due_within_minutes: {
          type: 'integer',
          minimum: 0,
          maximum: 43200,
          default: 4320,
        },
        include_overdue: { type: 'boolean', default: true },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listAssignments(auth, {
        completed: false,
        due_within_minutes:
          typeof args.due_within_minutes === 'number'
            ? args.due_within_minutes
            : 4320,
        include_overdue: args.include_overdue !== false,
        limit: typeof args.limit === 'number' ? args.limit : 100,
      }),
  },
  {
    name: 'create_assignment',
    description:
      'Create a new homework assignment. Supports date-only deadlines (due_date YYYY-MM-DD) or timed deadlines (due_date + due_time + due_timezone). Side effect: creates a new assignment in TaskTornado.',
    requiredScopes: ['assignments:write'],
    annotations: {
      title: 'Create Assignment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['class_id', 'title'],
      properties: {
        class_id: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        description: { type: 'string' },
        personal_notes: { type: 'string' },
        due_date: { type: 'string', description: 'YYYY-MM-DD or ISO-8601' },
        due_time: { type: 'string', description: 'HH:MM or HH:MM:SS' },
        due_at: { type: 'string', description: 'ISO-8601 instant' },
        due_timezone: { type: 'string', description: 'IANA timezone e.g. America/Los_Angeles' },
        due_date_only: { type: 'boolean' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        assignment_type: { type: 'string' },
        estimated_minutes: { type: 'integer', minimum: 0, maximum: 10080 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => service.createAssignment(auth, args),
  },
  {
    name: 'update_assignment',
    description:
      'Update specific fields of an existing assignment, optionally enforcing optimistic concurrency with expected_version. Side effect: modifies the assignment record.',
    requiredScopes: ['assignments:write'],
    annotations: {
      title: 'Update Assignment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assignment_id'],
      properties: {
        assignment_id: { type: 'string', format: 'uuid' },
        class_id: { type: 'string', format: 'uuid' },
        title: { type: 'string' },
        description: { type: ['string', 'null'] },
        personal_notes: { type: ['string', 'null'] },
        due_date: { type: 'string' },
        due_time: { type: ['string', 'null'] },
        due_timezone: { type: 'string' },
        due_date_only: { type: 'boolean' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        assignment_type: { type: 'string' },
        estimated_minutes: { type: ['integer', 'null'] },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => {
      const id = requireUuidArg(args, 'assignment_id');
      const { assignment_id: _id, ...rest } = args;
      return service.updateAssignment(auth, id, rest);
    },
  },
  {
    name: 'complete_assignment',
    description:
      'Mark an existing assignment complete in TaskTornado without implying external LMS submission unless external_submission_status is explicitly verified. Side effect: sets completed=true.',
    anyOfScopes: ['assignments:complete', 'assignments:write'],
    annotations: {
      title: 'Complete Assignment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assignment_id'],
      properties: {
        assignment_id: { type: 'string', format: 'uuid' },
        external_submission_status: {
          type: 'string',
          enum: ['unknown', 'not_submitted', 'turned_in', 'returned', 'reclaimed'],
        },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => {
      const id = requireUuidArg(args, 'assignment_id');
      const { assignment_id: _id, ...rest } = args;
      return service.completeAssignment(auth, id, rest);
    },
  },
  {
    name: 'reopen_assignment',
    description:
      'Reopen a completed assignment in TaskTornado. Side effect: sets completed=false.',
    anyOfScopes: ['assignments:complete', 'assignments:write'],
    annotations: {
      title: 'Reopen Assignment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assignment_id'],
      properties: {
        assignment_id: { type: 'string', format: 'uuid' },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => {
      const id = requireUuidArg(args, 'assignment_id');
      const { assignment_id: _id, ...rest } = args;
      return service.reopenAssignment(auth, id, rest);
    },
  },
  {
    name: 'upsert_external_assignment',
    description:
      'Idempotently synchronize an external assignment (e.g. Google Classroom) by (source_provider, external_id). Updates deadline/title/description without overwriting personal_notes, subtasks, or pinned status, and never creates duplicates.',
    requiredScopes: ['assignments:write'],
    annotations: {
      title: 'Upsert External Assignment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['source_provider', 'external_id', 'title'],
      properties: {
        source_provider: { type: 'string' },
        external_id: { type: 'string' },
        external_account_id: { type: 'string' },
        external_course_id: { type: 'string' },
        external_url: { type: 'string' },
        external_updated_at: { type: 'string' },
        class_id: { type: 'string', format: 'uuid' },
        class_name: { type: 'string' },
        auto_create_class: { type: 'boolean' },
        title: { type: 'string' },
        description: { type: ['string', 'null'] },
        due_date: { type: 'string' },
        due_time: { type: ['string', 'null'] },
        due_at: { type: 'string' },
        due_timezone: { type: 'string' },
        due_date_only: { type: 'boolean' },
        completed: { type: 'boolean' },
        external_submission_status: {
          type: 'string',
          enum: ['unknown', 'not_submitted', 'turned_in', 'returned', 'reclaimed'],
        },
        conflict_policy: {
          type: 'string',
          enum: ['preserve_personal_fields', 'fail_on_user_edit'],
        },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => service.upsertExternalAssignment(auth, args),
  },
  {
    name: 'delete_assignment',
    description:
      'Permanently delete an assignment. Destructive action requiring assignments:delete scope.',
    requiredScopes: ['assignments:delete'],
    annotations: {
      title: 'Delete Assignment',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assignment_id'],
      properties: {
        assignment_id: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.deleteAssignment(auth, requireUuidArg(args, 'assignment_id')),
  },
  {
    name: 'list_assessments',
    description:
      'List first-class assessments (ALPHA, BETA, exams, quizzes, midterms, finals) with topics, study materials, review guides, and preparation status.',
    requiredScopes: ['assessments:read'],
    annotations: {
      title: 'List Assessments',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        class_id: { type: 'string', format: 'uuid' },
        tomorrow: { type: 'boolean' },
        upcoming_only: { type: 'boolean' },
        status: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listAssessments(auth, {
        class_id: typeof args.class_id === 'string' ? args.class_id : undefined,
        tomorrow: typeof args.tomorrow === 'boolean' ? args.tomorrow : undefined,
        upcoming_only:
          typeof args.upcoming_only === 'boolean'
            ? args.upcoming_only
            : undefined,
        status: typeof args.status === 'string' ? args.status : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
  {
    name: 'get_upcoming_assessments',
    description:
      'Retrieve upcoming assessments (or specifically tomorrow assessments for 6 PM evening preparation reminders) with topics, study materials, and notes.',
    requiredScopes: ['assessments:read'],
    annotations: {
      title: 'Get Upcoming Assessments',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        tomorrow_only: {
          type: 'boolean',
          description:
            'If true, returns only assessments scheduled for tomorrow in the user local timezone.',
        },
        class_id: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listAssessments(auth, {
        upcoming_only: !args.tomorrow_only,
        tomorrow: Boolean(args.tomorrow_only),
        class_id: typeof args.class_id === 'string' ? args.class_id : undefined,
      }),
  },
  {
    name: 'create_assessment',
    description:
      'Create a first-class assessment (ALPHA, BETA, exam, quiz, midterm, final, project, presentation). Side effect: creates an assessment record.',
    requiredScopes: ['assessments:write'],
    annotations: {
      title: 'Create Assessment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['class_id', 'title', 'scheduled_date'],
      properties: {
        class_id: { type: 'string', format: 'uuid' },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        assessment_type: {
          type: 'string',
          enum: [
            'ALPHA',
            'BETA',
            'exam',
            'quiz',
            'midterm',
            'final',
            'project',
            'presentation',
          ],
        },
        scheduled_date: { type: 'string', description: 'YYYY-MM-DD' },
        scheduled_time: { type: 'string', description: 'HH:MM or HH:MM:SS' },
        scheduled_timezone: { type: 'string' },
        all_day: { type: 'boolean' },
        topics: { type: 'array', items: { type: 'string' } },
        study_materials: {
          type: 'array',
          items: { type: 'string' },
        },
        preparation_status: {
          type: 'string',
          enum: ['not_started', 'reviewing', 'practicing', 'ready', 'completed'],
        },
        importance: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'critical'],
        },
        date_confidence: { type: 'string', enum: ['confirmed', 'tentative'] },
        personal_notes: { type: 'string' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => service.createAssessment(auth, args),
  },
  {
    name: 'update_assessment',
    description:
      'Update assessment details, topics, review guide links, preparation status, or date confidence. Side effect: modifies assessment record.',
    requiredScopes: ['assessments:write'],
    annotations: {
      title: 'Update Assessment',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assessment_id'],
      properties: {
        assessment_id: { type: 'string', format: 'uuid' },
        title: { type: 'string' },
        scheduled_date: { type: 'string' },
        scheduled_time: { type: ['string', 'null'] },
        all_day: { type: 'boolean' },
        topics: { type: 'array', items: { type: 'string' } },
        preparation_status: {
          type: 'string',
          enum: ['not_started', 'reviewing', 'practicing', 'ready', 'completed'],
        },
        importance: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'critical'],
        },
        date_confidence: { type: 'string', enum: ['confirmed', 'tentative'] },
        personal_notes: { type: ['string', 'null'] },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => {
      const id = requireUuidArg(args, 'assessment_id');
      const { assessment_id: _id, ...rest } = args;
      return service.updateAssessment(auth, id, rest);
    },
  },
  {
    name: 'delete_assessment',
    description:
      'Permanently delete an assessment. Destructive action requiring assessments:delete scope.',
    requiredScopes: ['assessments:delete'],
    annotations: {
      title: 'Delete Assessment',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['assessment_id'],
      properties: {
        assessment_id: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.deleteAssessment(auth, requireUuidArg(args, 'assessment_id')),
  },
  {
    name: 'list_calendar_events',
    description:
      'List unified calendar items (or custom calendar events) within a date range.',
    requiredScopes: ['calendar:read'],
    annotations: {
      title: 'List Calendar Events',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        start_date: { type: 'string', description: 'YYYY-MM-DD' },
        end_date: { type: 'string', description: 'YYYY-MM-DD' },
        unified: {
          type: 'boolean',
          default: true,
          description:
            'If true, includes assignments, assessments, custom events, and school calendar events.',
        },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      args.unified === false
        ? service.listCalendarEvents(auth, {
            start_date:
              typeof args.start_date === 'string' ? args.start_date : undefined,
            end_date:
              typeof args.end_date === 'string' ? args.end_date : undefined,
          })
        : service.getUnifiedCalendar(auth, {
            start_date:
              typeof args.start_date === 'string' ? args.start_date : undefined,
            end_date:
              typeof args.end_date === 'string' ? args.end_date : undefined,
          }),
  },
  {
    name: 'create_calendar_event',
    description:
      'Create a study session or personal academic calendar event. Side effect: inserts a calendar event.',
    requiredScopes: ['calendar:write'],
    annotations: {
      title: 'Create Calendar Event',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['title', 'start_date'],
      properties: {
        class_id: { type: ['string', 'null'] },
        title: { type: 'string' },
        description: { type: 'string' },
        event_type: {
          type: 'string',
          enum: [
            'study_session',
            'class_event',
            'deadline',
            'exam_prep',
            'personal',
            'school_event',
            'other',
          ],
        },
        all_day: { type: 'boolean' },
        start_date: { type: 'string' },
        end_date: { type: 'string' },
        start_time: { type: 'string' },
        end_time: { type: 'string' },
        timezone: { type: 'string' },
        location: { type: 'string' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => service.createCalendarEvent(auth, args),
  },
  {
    name: 'update_calendar_event',
    description: 'Update a custom calendar event. Side effect: modifies event.',
    requiredScopes: ['calendar:write'],
    annotations: {
      title: 'Update Calendar Event',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['event_id'],
      properties: {
        event_id: { type: 'string', format: 'uuid' },
        title: { type: 'string' },
        start_date: { type: 'string' },
        start_time: { type: 'string' },
        end_time: { type: 'string' },
        description: { type: ['string', 'null'] },
        expected_version: { type: 'integer', minimum: 1 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) => {
      const id = requireUuidArg(args, 'event_id');
      const { event_id: _id, ...rest } = args;
      return service.updateCalendarEvent(auth, id, rest);
    },
  },
  {
    name: 'delete_calendar_event',
    description:
      'Permanently delete a custom calendar event. Destructive action requiring calendar:delete.',
    requiredScopes: ['calendar:delete'],
    annotations: {
      title: 'Delete Calendar Event',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['event_id'],
      properties: {
        event_id: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.deleteCalendarEvent(auth, requireUuidArg(args, 'event_id')),
  },
  {
    name: 'get_grades_summary',
    description:
      'Read self-tracked personal grades and graded assessment scores (requires grades:read). Never exposes shared classmates grades.',
    requiredScopes: ['grades:read'],
    annotations: {
      title: 'Get Personal Grades Summary',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    execute: (service, auth) => service.getGradesSummary(auth),
  },
  {
    name: 'get_reminder_preferences',
    description:
      'Retrieve reminder intervals, evening-before assessment prep settings, and active reminder candidates.',
    requiredScopes: ['reminders:read'],
    annotations: {
      title: 'Get Reminder Preferences & Candidates',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        window_minutes: { type: 'integer', minimum: 1, maximum: 43200 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.listReminders(auth, {
        windowMinutes:
          typeof args.window_minutes === 'number'
            ? args.window_minutes
            : undefined,
      }),
  },
  {
    name: 'update_reminder_preferences',
    description:
      'Update reminder delivery mode, assignment lead intervals, or evening-before assessment prep schedule. Side effect: updates user preferences.',
    requiredScopes: ['reminders:write'],
    annotations: {
      title: 'Update Reminder Preferences',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        timezone: { type: 'string' },
        reminder_preferences: { type: 'object' },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.updateReminderPreferences(auth, args),
  },
  {
    name: 'get_recent_changes',
    description:
      'Retrieve incremental resource changes since a previous sync cursor (for efficient hourly reconciliation).',
    anyOfScopes: [
      'profile:read',
      'classes:read',
      'assignments:read',
      'assessments:read',
      'calendar:read',
      'reminders:read',
    ],
    annotations: {
      title: 'Get Recent Incremental Changes',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string' },
        since: { type: 'string' },
        types: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
    execute: (service, auth, args) =>
      service.getChanges(auth, {
        cursor: typeof args.cursor === 'string' ? args.cursor : undefined,
        since: typeof args.since === 'string' ? args.since : undefined,
        types: typeof args.types === 'string' ? args.types : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      }),
  },
];

function toolIsAllowed(tool: McpToolDefinition, auth: IntegrationAuthContext): boolean {
  if (tool.requiredScopes && !hasAllScopes(auth.scopes, tool.requiredScopes)) {
    return false;
  }
  if (tool.anyOfScopes && !hasAnyScope(auth.scopes, tool.anyOfScopes)) {
    return false;
  }
  return true;
}

export type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

export type McpDispatchResult = {
  status: number;
  protocolVersion: string;
  body: Record<string, unknown> | null;
};

export async function handleMcpJsonRpc(
  service: IntegrationService,
  auth: IntegrationAuthContext,
  payload: unknown,
  headerProtocolVersion?: string | null
): Promise<McpDispatchResult> {
  const protocolVersion =
    headerProtocolVersion &&
    (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(
      headerProtocolVersion
    )
      ? headerProtocolVersion
      : SUPPORTED_MCP_PROTOCOL_VERSIONS[0];

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      status: 400,
      protocolVersion,
      body: {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid JSON-RPC request object.' },
      },
    };
  }

  const req = payload as JsonRpcRequest;
  const id = req.id !== undefined ? req.id : null;
  const method = req.method;
  const params =
    req.params && typeof req.params === 'object' && !Array.isArray(req.params)
      ? req.params
      : {};

  if (req.jsonrpc !== '2.0' || typeof method !== 'string') {
    return {
      status: 400,
      protocolVersion,
      body: {
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Expected JSON-RPC 2.0 request.' },
      },
    };
  }

  // Notifications carry no id and expect 202 Accepted with empty body.
  if (method.startsWith('notifications/') && req.id === undefined) {
    return { status: 202, protocolVersion, body: null };
  }

  if (method === 'initialize') {
    const requestedVersion =
      typeof params.protocolVersion === 'string'
        ? params.protocolVersion
        : protocolVersion;
    const negotiated = (
      SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]
    ).includes(requestedVersion)
      ? requestedVersion
      : SUPPORTED_MCP_PROTOCOL_VERSIONS[0];
    return {
      status: 200,
      protocolVersion: negotiated,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: {
            name: 'tasktornado-mcp',
            title: 'TaskTornado Academic Assistant MCP Server',
            version: '1.0.0',
          },
          instructions:
            'Use get_academic_overview or list_classes first to resolve class IDs. Use upsert_external_assignment when syncing external coursework from Google Classroom so duplicates are prevented and personal notes are preserved. Assessments are first-class items distinct from homework.',
        },
      },
    };
  }

  if (method === 'ping') {
    return {
      status: 200,
      protocolVersion,
      body: { jsonrpc: '2.0', id, result: {} },
    };
  }

  if (method === 'tools/list') {
    const allowedTools = MCP_TOOLS.filter((t) => toolIsAllowed(t, auth)).map(
      (tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: tool.annotations,
      })
    );
    return {
      status: 200,
      protocolVersion,
      body: {
        jsonrpc: '2.0',
        id,
        result: { tools: allowedTools },
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = typeof params.name === 'string' ? params.name : '';
    const args =
      params.arguments &&
      typeof params.arguments === 'object' &&
      !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};

    const tool = MCP_TOOLS.find((t) => t.name === toolName);
    if (!tool) {
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown MCP tool: ${toolName}` },
        },
      };
    }

    if (!toolIsAllowed(tool, auth)) {
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  error: 'insufficient_scope',
                  message: `Your credential lacks the required permission scope for ${tool.name}.`,
                  required_scopes: tool.requiredScopes || tool.anyOfScopes || [],
                }),
              },
            ],
          },
        },
      };
    }

    try {
      const mcpAuth: IntegrationAuthContext = {
        ...auth,
        channel: 'mcp',
      };
      const result = await tool.execute(service, mcpAuth, args);
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
            structuredContent:
              result && typeof result === 'object' && !Array.isArray(result)
                ? result
                : { data: result },
            isError: false,
          },
        },
      };
    } catch (error) {
      const message = isIntegrationError(error)
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Tool execution failed.';
      const code = isIntegrationError(error) ? error.code : 'validation_error';
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  error: code,
                  message,
                  ...(isIntegrationError(error) && error.details
                    ? { details: error.details }
                    : {}),
                }),
              },
            ],
          },
        },
      };
    }
  }

  if (method === 'resources/list') {
    const resources = [
      {
        uri: 'tasktornado://capabilities',
        name: 'TaskTornado Capabilities',
        description: 'Machine-readable API capability & scope manifest.',
        mimeType: 'application/json',
      },
      ...(hasAnyScope(auth.scopes, [
        'classes:read',
        'assignments:read',
        'assessments:read',
        'calendar:read',
      ])
        ? [
            {
              uri: 'tasktornado://overview',
              name: 'Academic Overview',
              description:
                'Consolidated academic snapshot of deadlines, assessments, classes, and calendar events.',
              mimeType: 'application/json',
            },
          ]
        : []),
      ...(hasAllScopes(auth.scopes, ['classes:read'])
        ? [
            {
              uri: 'tasktornado://classes',
              name: 'Classes',
              description: 'Enrolled and shared TaskTornado classes.',
              mimeType: 'application/json',
            },
          ]
        : []),
      ...(hasAllScopes(auth.scopes, ['profile:read'])
        ? [
            {
              uri: 'tasktornado://preferences',
              name: 'User Preferences',
              description: 'User timezone and reminder preferences.',
              mimeType: 'application/json',
            },
          ]
        : []),
    ];
    return {
      status: 200,
      protocolVersion,
      body: { jsonrpc: '2.0', id, result: { resources } },
    };
  }

  if (method === 'resources/read') {
    const uri = typeof params.uri === 'string' ? params.uri : '';
    try {
      let data: unknown;
      if (uri === 'tasktornado://capabilities') {
        data = await service.getCapabilities(auth);
      } else if (uri === 'tasktornado://overview') {
        data = await service.getOverview(auth);
      } else if (uri === 'tasktornado://classes') {
        data = await service.listClasses(auth, { limit: 100 });
      } else if (uri === 'tasktornado://preferences') {
        data = await service.getPreferences(auth);
      } else {
        return {
          status: 200,
          protocolVersion,
          body: {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Unknown resource URI: ${uri}` },
          },
        };
      }
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(data, null, 2),
              },
            ],
          },
        },
      };
    } catch (error) {
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32001,
            message:
              error instanceof Error ? error.message : 'Resource read failed.',
          },
        },
      };
    }
  }

  if (method === 'prompts/list') {
    return {
      status: 200,
      protocolVersion,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          prompts: [
            {
              name: 'classroom_reconciliation',
              description:
                'Safe hourly Google Classroom -> TaskTornado reconciliation workflow.',
            },
            {
              name: 'evening_assessment_prep',
              description:
                '6 PM evening-before assessment study briefing using tomorrow assessments.',
            },
            {
              name: 'deadline_escalation_check',
              description:
                'Verify incomplete deadlines before escalating 72h -> 1m reminders.',
            },
          ],
        },
      },
    };
  }

  if (method === 'prompts/get') {
    const name = typeof params.name === 'string' ? params.name : '';
    const map: Record<string, string> = {
      classroom_reconciliation:
        '1) Call get_recent_changes since your stored sync_cursor to respect manual edits. 2) Call list_classes to resolve class_id. 3) Call upsert_external_assignment with source_provider="google_classroom" and exact external_id. Never delete personal assignments lacking external_id, and never equate TaskTornado completion with Classroom submission.',
      evening_assessment_prep:
        'Call get_upcoming_assessments with tomorrow_only=true, then summarize each assessment title, class_name, assessment_type, topics, study_materials, review_guide_links, and personal_notes.',
      deadline_escalation_check:
        'Call list_upcoming_deadlines with due_within_minutes=4320 and verify completed=false immediately before delivering reminders in the user local timezone.',
    };
    const text = map[name];
    if (!text) {
      return {
        status: 200,
        protocolVersion,
        body: {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown prompt: ${name}` },
        },
      };
    }
    return {
      status: 200,
      protocolVersion,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          description: name,
          messages: [
            { role: 'user', content: { type: 'text', text } },
          ],
        },
      },
    };
  }

  return {
    status: 200,
    protocolVersion,
    body: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    },
  };
}
