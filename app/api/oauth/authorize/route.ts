import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  hasForeignOrigin,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';
import { SCOPE_DEFINITIONS, normalizeScopes } from '@/lib/integrations/scopes';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;

  try {
    const sp = new URL(request.url).searchParams;
    const validated = await getIntegrationService().validateAuthorizationRequest({
      client_id: sp.get('client_id') || '',
      redirect_uri: sp.get('redirect_uri') || '',
      response_type: sp.get('response_type') || '',
      scope: sp.get('scope'),
      code_challenge: sp.get('code_challenge') || '',
      code_challenge_method: sp.get('code_challenge_method'),
      resource: sp.get('resource'),
    });

    return jsonApiSuccess({
      client: {
        client_id: validated.client.client_id,
        client_name: validated.client.client_name,
        client_uri: validated.client.client_uri,
      },
      scopes: validated.scopes.map((scope) => SCOPE_DEFINITIONS[scope]),
      resource: validated.resource,
    });
  } catch (error) {
    return jsonApiError(error);
  }
}

export async function POST(request: NextRequest) {
  if (hasForeignOrigin(request)) {
    return NextResponse.json(
      { error: { code: 'forbidden', message: 'Invalid request origin.' } },
      { status: 403 }
    );
  }
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;

  try {
    const body = await readBoundedJson<{
      client_id: string;
      redirect_uri: string;
      response_type: string;
      scopes?: string[];
      scope?: string;
      code_challenge: string;
      code_challenge_method?: string;
      resource?: string | null;
      state?: string;
      decision?: 'approve' | 'deny';
    }>(request, 16_384);

    if (body.decision === 'deny') {
      await getIntegrationService().validateClientRedirectUri(
        body.client_id || '',
        body.redirect_uri || ''
      );
      const target = new URL(body.redirect_uri);
      target.searchParams.set('error', 'access_denied');
      if (body.state) target.searchParams.set('state', body.state);
      return jsonApiSuccess({ redirect_to: target.toString() });
    }

    const approvedScopes = body.scopes?.length
      ? normalizeScopes(body.scopes)
      : normalizeScopes((body.scope || '').split(/\s+/));

    const code = await getIntegrationService().createAuthorizationCode(
      access.user.id,
      {
        client_id: body.client_id,
        redirect_uri: body.redirect_uri,
        response_type: body.response_type || 'code',
        scopes: approvedScopes,
        code_challenge: body.code_challenge,
        code_challenge_method: body.code_challenge_method || 'S256',
        resource: body.resource ?? null,
      }
    );

    const target = new URL(body.redirect_uri);
    target.searchParams.set('code', code);
    if (body.state) target.searchParams.set('state', body.state);

    return jsonApiSuccess({ redirect_to: target.toString() });
  } catch (error) {
    return jsonApiError(error);
  }
}
