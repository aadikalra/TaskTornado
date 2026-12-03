export const INTEGRATION_SCOPES = [
  'profile:read',
  'classes:read',
  'classes:write',
  'classes:delete',
  'assignments:read',
  'assignments:write',
  'assignments:complete',
  'assignments:delete',
  'assessments:read',
  'assessments:write',
  'assessments:delete',
  'calendar:read',
  'calendar:write',
  'calendar:delete',
  'grades:read',
  'grades:write',
  'reminders:read',
  'reminders:write',
  'webhooks:read',
  'webhooks:write',
] as const;

export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number];

export type ScopeCategory =
  | 'Account'
  | 'Classes'
  | 'Assignments'
  | 'Assessments'
  | 'Calendar'
  | 'Grades'
  | 'Reminders'
  | 'Webhooks';

export interface ScopeDefinition {
  scope: IntegrationScope;
  category: ScopeCategory;
  label: string;
  description: string;
  destructive: boolean;
  sensitive: boolean;
}

export const SCOPE_DEFINITIONS: Record<IntegrationScope, ScopeDefinition> = {
  'profile:read': {
    scope: 'profile:read',
    category: 'Account',
    label: 'Read account profile & preferences',
    description: 'View account metadata, timezone, and API capabilities.',
    destructive: false,
    sensitive: false,
  },
  'classes:read': {
    scope: 'classes:read',
    category: 'Classes',
    label: 'Read classes',
    description: 'List enrolled and shared classes (without grade percentages).',
    destructive: false,
    sensitive: false,
  },
  'classes:write': {
    scope: 'classes:write',
    category: 'Classes',
    label: 'Create & update classes',
    description: 'Create new classes and update class names, icons, colors, or sync metadata.',
    destructive: false,
    sensitive: false,
  },
  'classes:delete': {
    scope: 'classes:delete',
    category: 'Classes',
    label: 'Delete or leave classes',
    description: 'Permanently delete personal classes (and their coursework) or leave shared classes.',
    destructive: true,
    sensitive: false,
  },
  'assignments:read': {
    scope: 'assignments:read',
    category: 'Assignments',
    label: 'Read assignments',
    description: 'View homework, deadlines, subtasks, links, and personal notes.',
    destructive: false,
    sensitive: false,
  },
  'assignments:write': {
    scope: 'assignments:write',
    category: 'Assignments',
    label: 'Create, update & sync assignments',
    description: 'Create, edit, and upsert external assignments while preserving user fields.',
    destructive: false,
    sensitive: false,
  },
  'assignments:complete': {
    scope: 'assignments:complete',
    category: 'Assignments',
    label: 'Complete & reopen assignments',
    description: 'Mark assignments complete or reopen them without broader edit or delete rights.',
    destructive: false,
    sensitive: false,
  },
  'assignments:delete': {
    scope: 'assignments:delete',
    category: 'Assignments',
    label: 'Delete assignments',
    description: 'Permanently delete assignments.',
    destructive: true,
    sensitive: false,
  },
  'assessments:read': {
    scope: 'assessments:read',
    category: 'Assessments',
    label: 'Read tests & assessments',
    description: 'View upcoming tests, quizzes, topics, study materials, and prep status.',
    destructive: false,
    sensitive: false,
  },
  'assessments:write': {
    scope: 'assessments:write',
    category: 'Assessments',
    label: 'Create & update assessments',
    description: 'Schedule and update assessments, study materials, and preparation status.',
    destructive: false,
    sensitive: false,
  },
  'assessments:delete': {
    scope: 'assessments:delete',
    category: 'Assessments',
    label: 'Delete assessments',
    description: 'Permanently delete tests and assessments.',
    destructive: true,
    sensitive: false,
  },
  'calendar:read': {
    scope: 'calendar:read',
    category: 'Calendar',
    label: 'Read calendar & events',
    description: 'Read unified academic calendar items, school calendar events, and personal events.',
    destructive: false,
    sensitive: false,
  },
  'calendar:write': {
    scope: 'calendar:write',
    category: 'Calendar',
    label: 'Create & update calendar events',
    description: 'Create and update study sessions and custom calendar events.',
    destructive: false,
    sensitive: false,
  },
  'calendar:delete': {
    scope: 'calendar:delete',
    category: 'Calendar',
    label: 'Delete calendar events',
    description: 'Permanently delete custom calendar events.',
    destructive: true,
    sensitive: false,
  },
  'grades:read': {
    scope: 'grades:read',
    category: 'Grades',
    label: 'Read personal grades',
    description: 'Read self-tracked class grades, grade calculator items, and test scores.',
    destructive: false,
    sensitive: true,
  },
  'grades:write': {
    scope: 'grades:write',
    category: 'Grades',
    label: 'Update personal grades',
    description: 'Update self-tracked personal class grades and test scores (never official school gradebooks).',
    destructive: false,
    sensitive: true,
  },
  'reminders:read': {
    scope: 'reminders:read',
    category: 'Reminders',
    label: 'Read reminder preferences & escalations',
    description: 'Read reminder schedules, deadline-relative intervals, and evening prep candidates.',
    destructive: false,
    sensitive: false,
  },
  'reminders:write': {
    scope: 'reminders:write',
    category: 'Reminders',
    label: 'Manage reminder preferences',
    description: 'Update reminder preferences, lead times, and per-item reminder rules.',
    destructive: false,
    sensitive: false,
  },
  'webhooks:read': {
    scope: 'webhooks:read',
    category: 'Webhooks',
    label: 'Read webhook subscriptions',
    description: 'Inspect configured webhook endpoints and delivery logs.',
    destructive: false,
    sensitive: false,
  },
  'webhooks:write': {
    scope: 'webhooks:write',
    category: 'Webhooks',
    label: 'Manage webhook subscriptions',
    description: 'Create, update, test, and delete webhook subscriptions.',
    destructive: true,
    sensitive: false,
  },
};

export type IntegrationPresetId =
  | 'read_only'
  | 'academic_assistant'
  | 'assignment_sync'
  | 'custom';

export interface IntegrationPreset {
  id: IntegrationPresetId;
  name: string;
  summary: string;
  recommended?: boolean;
  scopes: IntegrationScope[];
}

export const INTEGRATION_PRESETS: Record<
  Exclude<IntegrationPresetId, 'custom'>,
  IntegrationPreset
> = {
  read_only: {
    id: 'read_only',
    name: 'Read-only assistant',
    summary:
      'Inspect classes, assignments, assessments, calendar, and reminders without modifying any academic data.',
    scopes: [
      'profile:read',
      'classes:read',
      'assignments:read',
      'assessments:read',
      'calendar:read',
      'reminders:read',
    ],
  },
  academic_assistant: {
    id: 'academic_assistant',
    name: 'Academic management assistant',
    summary:
      'Manage classes, assignments, assessments, calendar events, and reminders without destructive delete or grade access.',
    recommended: true,
    scopes: [
      'profile:read',
      'classes:read',
      'classes:write',
      'assignments:read',
      'assignments:write',
      'assignments:complete',
      'assessments:read',
      'assessments:write',
      'calendar:read',
      'calendar:write',
      'reminders:read',
      'reminders:write',
    ],
  },
  assignment_sync: {
    id: 'assignment_sync',
    name: 'Assignment synchronization agent',
    summary:
      'Discover classes, upsert external coursework, mark assignments complete, and poll incremental changes.',
    scopes: [
      'profile:read',
      'classes:read',
      'classes:write',
      'assignments:read',
      'assignments:write',
      'assignments:complete',
      'assessments:read',
      'assessments:write',
      'reminders:read',
    ],
  },
};

const VALID_SCOPE_SET = new Set<string>(INTEGRATION_SCOPES);

export function isValidScope(scope: string): scope is IntegrationScope {
  return VALID_SCOPE_SET.has(scope);
}

export function normalizeScopes(scopes: readonly string[]): IntegrationScope[] {
  const unique = new Set<IntegrationScope>();
  for (const raw of scopes) {
    const trimmed = raw.trim();
    if (isValidScope(trimmed)) {
      unique.add(trimmed);
    }
  }
  return INTEGRATION_SCOPES.filter((scope) => unique.has(scope));
}

export function parseScopeString(scopeString: string | null | undefined): IntegrationScope[] {
  if (!scopeString) return [];
  return normalizeScopes(scopeString.split(/\s+/));
}

export function hasScope(
  granted: readonly string[],
  required: IntegrationScope
): boolean {
  return granted.includes(required);
}

export function hasAllScopes(
  granted: readonly string[],
  required: readonly IntegrationScope[]
): boolean {
  return required.every((scope) => granted.includes(scope));
}

export function hasAnyScope(
  granted: readonly string[],
  required: readonly IntegrationScope[]
): boolean {
  return required.some((scope) => granted.includes(scope));
}

export function isDestructiveScope(scope: IntegrationScope): boolean {
  return SCOPE_DEFINITIONS[scope].destructive;
}

export function isSensitiveScope(scope: IntegrationScope): boolean {
  return SCOPE_DEFINITIONS[scope].sensitive;
}
