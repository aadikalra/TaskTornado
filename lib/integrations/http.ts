import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

import { guardAuthenticatedRequest } from '@/lib/api/request-guard';
import { IntegrationError, isIntegrationError } from './errors';
import { formatETag } from './pagination';
import type { IntegrationScope } from './scopes';
import { IntegrationService } from './service';
import { SupabaseIntegrationRepository } from './supabase-repository';
import type { IntegrationAuthContext } from './types';

let _service: IntegrationService | null = null;

export function getIntegrationService(): IntegrationService {
  if (!_service) {
    _service = new IntegrationService(new SupabaseIntegrationRepository());
  }
  return _service;
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')?.trim();
  if (!header) return null;
  const [scheme, token, ...extra] = header.split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || !token || extra.length > 0) {
    return null;
  }
  return token;
}

export function getClientIp(request: Request): string | null {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    null
  );
}

export function hasForeignOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  return origin !== new URL(request.url).origin;
}

export async function readBoundedJson<T = unknown>(
  request: Request,
  maxBytes = 65_536
): Promise<T> {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new IntegrationError({
      status: 413,
      code: 'payload_too_large',
      message: `Request body exceeds ${maxBytes} bytes.`,
    });
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new IntegrationError({
      status: 413,
      code: 'payload_too_large',
      message: `Request body exceeds ${maxBytes} bytes.`,
    });
  }
  if (!raw.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Request body must be valid JSON.',
    });
  }
}

export async function readOptionalJson<T = unknown>(
  request: Request,
  maxBytes = 65_536
): Promise<T> {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new IntegrationError({
      status: 413,
      code: 'payload_too_large',
      message: `Request body exceeds ${maxBytes} bytes.`,
    });
  }
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Request body must be valid JSON.',
    });
  }
}

export async function authenticateIntegrationRequest(
  request: Request,
  options: {
    requiredScopes?: IntegrationScope[];
    anyOfScopes?: IntegrationScope[];
    isWrite?: boolean;
    channel?: 'rest' | 'mcp';
  } = {}
): Promise<IntegrationAuthContext> {
  const token = extractBearerToken(request);
  const service = getIntegrationService();
  return service.authenticateBearerToken(token, {
    ...options,
    clientIp: getClientIp(request),
  });
}

export async function authenticateSessionRequest(request: Request) {
  const access = await guardAuthenticatedRequest(request, {
    limit: 60,
    windowMs: 60_000,
    rateLimitKey: 'integrations-ui',
  });
  return access;
}

export function jsonApiSuccess(
  body: unknown,
  options: {
    status?: number;
    auth?: IntegrationAuthContext;
    version?: number;
    replayed?: boolean;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Request-Id': randomUUID(),
    ...(options.auth?.rateLimitHeaders || {}),
    ...(options.headers || {}),
  };
  if (options.version !== undefined) {
    headers.ETag = formatETag(options.version);
  }
  if (options.replayed) {
    headers['Idempotency-Replayed'] = 'true';
  }
  return NextResponse.json(body, {
    status: options.status ?? 200,
    headers,
  });
}

export function jsonApiError(error: unknown, requestOrigin?: string) {
  const requestId = randomUUID();
  if (isIntegrationError(error)) {
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
      'X-Request-Id': requestId,
      ...(error.headers || {}),
    };
    if (error.status === 401 && requestOrigin) {
      headers['WWW-Authenticate'] =
        `Bearer realm="TaskTornado", resource_metadata="${requestOrigin}/.well-known/oauth-protected-resource"`;
    } else if (error.status === 403 && error.requiredScopes?.length) {
      headers['WWW-Authenticate'] =
        `Bearer error="insufficient_scope", scope="${error.requiredScopes.join(' ')}"`;
    }
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.status, headers }
    );
  }

  console.error('Unhandled integration API error:', error);
  return NextResponse.json(
    {
      error: {
        code: 'internal_error',
        message: 'An unexpected error occurred while processing the request.',
      },
    },
    {
      status: 500,
      headers: {
        'Cache-Control': 'no-store',
        'X-Request-Id': requestId,
      },
    }
  );
}
