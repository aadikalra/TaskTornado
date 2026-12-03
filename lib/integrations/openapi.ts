// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { SCOPE_DEFINITIONS } from './scopes.ts';

export function buildOpenApiSpec(serverOrigin = 'https://tasktornado.app') {
  const scopesMap = Object.fromEntries(
    Object.values(SCOPE_DEFINITIONS).map((s) => [s.scope, s.description])
  );

  return {
    openapi: '3.1.0',
    info: {
      title: 'TaskTornado Autonomous Agent API',
      version: '1.0.0',
      description:
        'Production REST API for TaskTornado enabling external AI assistants, autonomous agents, and third-party applications to securely manage classes, assignments, first-class assessments, calendars, personal grades, reminders, incremental sync cursors, and webhooks on behalf of authorized users.',
    },
    servers: [
      {
        url: `${serverOrigin}/api/v1`,
        description: 'TaskTornado REST API v1',
      },
    ],
    security: [{ bearerAuth: [] }, { oauth2Pkce: ['assignments:read'] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'Personal Access Token (tt_pat_...) or OAuth 2.1 access token (tt_oat_...).',
        },
        oauth2Pkce: {
          type: 'oauth2',
          flows: {
            authorizationCode: {
              authorizationUrl: `${serverOrigin}/oauth/authorize`,
              tokenUrl: `${serverOrigin}/api/oauth/token`,
              refreshUrl: `${serverOrigin}/api/oauth/token`,
              scopes: scopesMap,
            },
          },
        },
      },
      parameters: {
        IdempotencyKey: {
          name: 'Idempotency-Key',
          in: 'header',
          required: false,
          schema: { type: 'string', maxLength: 128 },
          description:
            'Optional unique key for retry-safe mutations. Replaying with the same key and body returns the original response.',
        },
        IfMatchVersion: {
          name: 'If-Match',
          in: 'header',
          required: false,
          schema: { type: 'string' },
          description:
            'Optional optimistic concurrency ETag/version (e.g. "v3" or "3"). Returns 409 version_conflict if stale.',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: { type: 'object', additionalProperties: true },
              },
            },
          },
        },
        Class: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            color: { type: ['string', 'null'] },
            icon: { type: ['string', 'null'] },
            is_shared: { type: 'boolean' },
            source_provider: { type: 'string' },
            external_id: { type: ['string', 'null'] },
            version: { type: 'integer' },
          },
        },
        Assignment: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            class_id: { type: 'string', format: 'uuid' },
            class_name: { type: ['string', 'null'] },
            title: { type: 'string' },
            description: { type: ['string', 'null'] },
            personal_notes: { type: ['string', 'null'] },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            assignment_type: { type: 'string' },
            estimated_minutes: { type: ['integer', 'null'] },
            completed: { type: 'boolean' },
            due_date_only: { type: 'boolean' },
            due_date: { type: 'string', format: 'date' },
            due_time: { type: ['string', 'null'] },
            due_timezone: { type: 'string' },
            due_at: { type: ['string', 'null'], format: 'date-time' },
            due_at_local: { type: 'string' },
            effective_due_at: { type: 'string', format: 'date-time' },
            minutes_until_due: { type: 'integer' },
            urgency_bucket: { type: 'string' },
            source_provider: { type: 'string' },
            external_id: { type: ['string', 'null'] },
            external_url: { type: ['string', 'null'] },
            external_submission_status: { type: 'string' },
            version: { type: 'integer' },
          },
        },
        Assessment: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            kind: { type: 'string', const: 'assessment' },
            class_id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            assessment_type: { type: 'string' },
            all_day: { type: 'boolean' },
            scheduled_date: { type: 'string', format: 'date' },
            scheduled_time: { type: ['string', 'null'] },
            scheduled_timezone: { type: 'string' },
            topics: { type: 'array', items: { type: 'string' } },
            study_materials: { type: 'array', items: { type: 'object' } },
            review_guide_links: { type: 'array', items: { type: 'object' } },
            preparation_status: { type: 'string' },
            importance: { type: 'string' },
            date_confidence: { type: 'string', enum: ['confirmed', 'tentative'] },
            personal_notes: { type: ['string', 'null'] },
            version: { type: 'integer' },
          },
        },
      },
    },
    paths: {
      '/capabilities': {
        get: {
          summary: 'Discover API capabilities, scopes, presets, and endpoints',
          security: [],
          responses: { '200': { description: 'Capability manifest' } },
        },
      },
      '/me': {
        get: {
          summary: 'Get authenticated user profile and active token metadata',
          responses: { '200': { description: 'User & credential summary' } },
        },
      },
      '/preferences': {
        get: {
          summary: 'Get user timezone, date formatting, and reminder preferences',
          responses: { '200': { description: 'User preferences' } },
        },
        patch: {
          summary: 'Update user timezone or reminder preferences',
          responses: { '200': { description: 'Updated preferences' } },
        },
      },
      '/overview': {
        get: {
          summary: 'Consolidated academic snapshot for autonomous agents',
          parameters: [
            { name: 'days_ahead', in: 'query', schema: { type: 'integer', default: 14 } },
            { name: 'include_completed', in: 'query', schema: { type: 'boolean' } },
          ],
          responses: { '200': { description: 'Consolidated academic snapshot' } },
        },
      },
      '/classes': {
        get: { summary: 'List classes', responses: { '200': { description: 'Paginated classes' } } },
        post: {
          summary: 'Create a class',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
          responses: { '201': { description: 'Created class' } },
        },
      },
      '/classes/{id}': {
        get: { summary: 'Get a class by ID', responses: { '200': { description: 'Class' } } },
        patch: {
          summary: 'Update a class',
          parameters: [{ $ref: '#/components/parameters/IfMatchVersion' }],
          responses: { '200': { description: 'Updated class' } },
        },
        delete: { summary: 'Delete or leave a class', responses: { '200': { description: 'Deleted' } } },
      },
      '/assignments': {
        get: {
          summary: 'List and filter assignments',
          parameters: [
            { name: 'class_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
            { name: 'completed', in: 'query', schema: { type: 'boolean' } },
            { name: 'priority', in: 'query', schema: { type: 'string', enum: ['low', 'medium', 'high'] } },
            { name: 'assignment_type', in: 'query', schema: { type: 'string' } },
            { name: 'source', in: 'query', schema: { type: 'string' } },
            { name: 'due_after', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'due_before', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'due_within_minutes', in: 'query', schema: { type: 'integer' } },
            { name: 'cursor', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Paginated assignments' } },
        },
        post: {
          summary: 'Create an assignment',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
          responses: { '201': { description: 'Created assignment' } },
        },
      },
      '/assignments/upsert': {
        post: {
          summary: 'Idempotently create or update an assignment by external source identifier while preserving personal user fields',
          parameters: [
            { $ref: '#/components/parameters/IdempotencyKey' },
            { $ref: '#/components/parameters/IfMatchVersion' },
          ],
          responses: {
            '200': { description: 'Updated or unchanged existing assignment' },
            '201': { description: 'Created new synced assignment' },
            '409': { description: 'Version conflict or user edit conflict' },
          },
        },
      },
      '/assignments/{id}': {
        get: { summary: 'Get assignment by ID', responses: { '200': { description: 'Assignment' } } },
        patch: {
          summary: 'Update assignment fields',
          parameters: [{ $ref: '#/components/parameters/IfMatchVersion' }],
          responses: { '200': { description: 'Updated assignment' } },
        },
        delete: { summary: 'Delete assignment', responses: { '200': { description: 'Deleted' } } },
      },
      '/assignments/{id}/complete': {
        post: {
          summary: 'Mark an assignment complete',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
          responses: { '200': { description: 'Completed assignment' } },
        },
      },
      '/assignments/{id}/reopen': {
        post: {
          summary: 'Reopen a completed assignment',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
          responses: { '200': { description: 'Reopened assignment' } },
        },
      },
      '/assessments': {
        get: {
          summary: 'List first-class assessments (tests, quizzes, ALPHAs, BETAs, exams)',
          parameters: [
            { name: 'tomorrow', in: 'query', schema: { type: 'boolean' } },
            { name: 'upcoming_only', in: 'query', schema: { type: 'boolean' } },
            { name: 'class_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
          ],
          responses: { '200': { description: 'Paginated assessments' } },
        },
        post: {
          summary: 'Create an assessment',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
          responses: { '201': { description: 'Created assessment' } },
        },
      },
      '/assessments/{id}': {
        get: { summary: 'Get assessment by ID', responses: { '200': { description: 'Assessment' } } },
        patch: {
          summary: 'Update assessment',
          parameters: [{ $ref: '#/components/parameters/IfMatchVersion' }],
          responses: { '200': { description: 'Updated assessment' } },
        },
        delete: { summary: 'Delete assessment', responses: { '200': { description: 'Deleted' } } },
      },
      '/calendar': {
        get: {
          summary: 'Get unified academic calendar (assignments, assessments, personal events, school calendar)',
          responses: { '200': { description: 'Unified calendar' } },
        },
      },
      '/calendar/events': {
        get: { summary: 'List custom calendar events', responses: { '200': { description: 'Paginated calendar events' } } },
        post: { summary: 'Create a calendar event', responses: { '201': { description: 'Created event' } } },
      },
      '/calendar/events/{id}': {
        get: { summary: 'Get calendar event', responses: { '200': { description: 'Calendar event' } } },
        patch: { summary: 'Update calendar event', responses: { '200': { description: 'Updated event' } } },
        delete: { summary: 'Delete calendar event', responses: { '200': { description: 'Deleted' } } },
      },
      '/grades': {
        get: {
          summary: 'Read personal self-tracked grades and graded assessment scores (requires grades:read)',
          responses: { '200': { description: 'Personal grades summary' } },
        },
      },
      '/grades/classes/{id}': {
        patch: {
          summary: 'Update personal class grade tracking (requires grades:write; never modifies official gradebooks)',
          responses: { '200': { description: 'Updated personal grade' } },
        },
      },
      '/grades/assessments/{id}': {
        patch: {
          summary: 'Update personal assessment score/grade (requires grades:write)',
          responses: { '200': { description: 'Updated assessment score' } },
        },
      },
      '/reminders': {
        get: {
          summary: 'Get reminder rules, deadline escalation candidates, and evening-before assessment prep reminders',
          responses: { '200': { description: 'Reminder candidates and rules' } },
        },
        post: { summary: 'Create or update a per-item reminder rule', responses: { '200': { description: 'Reminder rule' } } },
      },
      '/reminders/{id}': {
        patch: { summary: 'Update a reminder rule', responses: { '200': { description: 'Updated rule' } } },
        delete: { summary: 'Delete a reminder rule', responses: { '200': { description: 'Deleted' } } },
      },
      '/reminders/preferences': {
        get: { summary: 'Get reminder schedule preferences', responses: { '200': { description: 'Reminder preferences' } } },
        patch: { summary: 'Update reminder schedule preferences', responses: { '200': { description: 'Updated preferences' } } },
      },
      '/changes': {
        get: {
          summary: 'Retrieve incremental resource changes since a sequence cursor',
          parameters: [
            { name: 'cursor', in: 'query', schema: { type: 'string' } },
            { name: 'since', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'types', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Ordered incremental changes and next_cursor' } },
        },
      },
      '/webhooks': {
        get: { summary: 'List webhook subscriptions', responses: { '200': { description: 'Webhooks' } } },
        post: { summary: 'Create an HTTPS webhook subscription with HMAC-SHA256 signing', responses: { '201': { description: 'Webhook and one-time signing secret' } } },
      },
      '/webhooks/{id}': {
        get: { summary: 'Get webhook subscription', responses: { '200': { description: 'Webhook' } } },
        patch: { summary: 'Update webhook subscription', responses: { '200': { description: 'Updated webhook' } } },
        delete: { summary: 'Delete webhook subscription', responses: { '200': { description: 'Deleted' } } },
      },
      '/webhooks/{id}/test': {
        post: { summary: 'Send a signed test webhook delivery', responses: { '200': { description: 'Delivery result' } } },
      },
      '/webhooks/{id}/deliveries': {
        get: { summary: 'List recent delivery logs for a webhook', responses: { '200': { description: 'Delivery logs' } } },
      },
    },
  };
}
