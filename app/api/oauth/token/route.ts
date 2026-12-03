import { NextRequest } from 'next/server';
import { IntegrationError } from '@/lib/integrations/errors';
import {
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

async function parseTokenBody(request: NextRequest): Promise<Record<string, string>> {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > 16_384) {
    throw new IntegrationError({
      status: 413,
      code: 'payload_too_large',
      message: 'Token request body is too large.',
    });
  }
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }
  const form = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  form.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export async function POST(request: NextRequest) {
  try {
    const params = await parseTokenBody(request);
    const service = getIntegrationService();

    if (params.grant_type === 'authorization_code') {
      if (
        !params.code ||
        !params.client_id ||
        !params.redirect_uri ||
        !params.code_verifier
      ) {
        throw new IntegrationError({
          status: 400,
          code: 'invalid_request',
          message:
            'code, client_id, redirect_uri, and code_verifier are required.',
        });
      }
      const tokenResponse = await service.exchangeAuthorizationCode({
        code: params.code,
        client_id: params.client_id,
        redirect_uri: params.redirect_uri,
        code_verifier: params.code_verifier,
        resource: params.resource ?? null,
      });
      return jsonApiSuccess(tokenResponse);
    }

    if (params.grant_type === 'refresh_token') {
      if (!params.refresh_token || !params.client_id) {
        throw new IntegrationError({
          status: 400,
          code: 'invalid_request',
          message: 'refresh_token and client_id are required.',
        });
      }
      const tokenResponse = await service.refreshOAuthToken({
        refresh_token: params.refresh_token,
        client_id: params.client_id,
        resource: params.resource ?? null,
      });
      return jsonApiSuccess(tokenResponse);
    }

    throw new IntegrationError({
      status: 400,
      code: 'invalid_request',
      message:
        'Unsupported grant_type. Use authorization_code or refresh_token.',
    });
  } catch (error) {
    return jsonApiError(error);
  }
}
