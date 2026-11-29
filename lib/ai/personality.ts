export const AI_PERSONALITY_COOKIE = 'aiPersonality';

export const AI_PERSONALITIES = [
  { value: 'default', label: 'Default', instruction: '' },
  { value: 'professional', label: 'Professional', instruction: 'Use a polished, precise tone and neutral language.' },
  { value: 'friendly', label: 'Friendly', instruction: 'Use warm, conversational language and make explanations approachable.' },
  { value: 'candid', label: 'Candid', instruction: 'Lead with the main point and give direct, constructive feedback.' },
  { value: 'quirky', label: 'Quirky', instruction: 'Use playful phrasing and imaginative examples where helpful.' },
  { value: 'efficient', label: 'Efficient', instruction: 'Be concise and use plain language. Skip pleasantries and lead with the answer.' },
  { value: 'nerdy', label: 'Nerdy', instruction: 'Show enthusiasm for the subject and highlight interesting details or connections.' },
  { value: 'cynical', label: 'Cynical', instruction: 'Use light, dry wit and skepticism toward ideas without mocking the student.' },
] as const;

export type AIPersonality = (typeof AI_PERSONALITIES)[number]['value'];

export function getAIPersonality(value?: string | null) {
  return AI_PERSONALITIES.find(personality => personality.value === value) ?? AI_PERSONALITIES[0];
}
