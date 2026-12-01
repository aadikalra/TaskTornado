import { getAccountAiLimitMultiplier } from '@/lib/planTier';

export type AiAction =
  | 'quick'
  | 'tutor'
  | 'bulk_generation'
  | 'guardian'
  | 'translation'
  | 'grader'
  | 'copilot';

export type ServerPlanTier = 'free';

// Enforce daily hosted AI allowances and show usage controls in the app.
export const AI_DAILY_ALLOWANCE_ENABLED = true;

export const AI_PLAN_LIMITS = {
  free: {
    quick: 20,
    tutor: 8,
    bulk_generation: 3,
    guardian: 0,
    translation: 20,
    grader: 8,
    copilot: 20,
    combined: 25,
  }
} as const;

export function getAiLimits(tier: ServerPlanTier = 'free', email?: string | null): Record<AiAction | 'combined', number> {
  const limits = AI_PLAN_LIMITS[tier];
  const multiplier = getAccountAiLimitMultiplier(email);
  if (multiplier === 1) return limits;
  return Object.fromEntries(
    Object.entries(limits).map(([action, limit]) => [action, limit * multiplier])
  ) as Record<AiAction | 'combined', number>;
}

export const AI_MODEL_ROUTES: Record<AiAction, readonly string[]> = {
  quick: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
  ],
  tutor: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
  ],
  bulk_generation: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
  ],
  guardian: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.1-8b-instant',
  ],
  translation: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
  ],
  grader: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
  ],
  copilot: [
    'openai/gpt-oss-20b',
    'openai/gpt-oss-120b',
    'llama-3.1-8b-instant',
  ],
};

export const AI_OUTPUT_LIMITS: Record<AiAction, number> = {
  quick: 3500,
  tutor: 3500,
  bulk_generation: 3500,
  guardian: 3500,
  translation: 3500,
  grader: 3500,
  copilot: 3500,
};

export function getAiActionForRequestedModel(model: unknown): AiAction {
  if (model === 'bulk_generation') {
    return 'bulk_generation';
  }

  if (
    model === 'tutor' ||
    model === 'gemini-2.5-flash-lite' ||
    model === 'gpt-oss:20b-cloud' ||
    model === 'openai/gpt-oss-20b'
  ) {
    return 'tutor';
  }

  return 'quick';
}
