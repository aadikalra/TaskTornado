import type { IntegrationScope } from './scopes';

export type IntegrationErrorCode =
  | 'unauthorized'
  | 'invalid_token'
  | 'token_expired'
  | 'token_revoked'
  | 'insufficient_scope'
  | 'account_not_eligible'
  | 'parental_consent_required'
  | 'eligibility_setup_required'
  | 'forbidden'
  | 'not_found'
  | 'validation_error'
  | 'version_conflict'
  | 'idempotency_key_mismatch'
  | 'rate_limited'
  | 'payload_too_large'
  | 'ssrf_blocked'
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'internal_error';

export class IntegrationError extends Error {
  readonly status: number;
  readonly code: IntegrationErrorCode;
  readonly details?: Record<string, unknown>;
  readonly headers?: Record<string, string>;
  readonly requiredScopes?: IntegrationScope[];

  constructor(options: {
    status: number;
    code: IntegrationErrorCode;
    message: string;
    details?: Record<string, unknown>;
    headers?: Record<string, string>;
    requiredScopes?: IntegrationScope[];
  }) {
    super(options.message);
    this.name = 'IntegrationError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.headers = options.headers;
    this.requiredScopes = options.requiredScopes;
  }
}

export function isIntegrationError(error: unknown): error is IntegrationError {
  return error instanceof IntegrationError;
}
