import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  hasForeignOrigin,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';
import { INTEGRATION_SCOPES } from '@/lib/integrations/scopes';
import type { IntegrationAuthContext } from '@/lib/integrations/types';

export const runtime = 'nodejs';

function sessionAuth(userId: string): IntegrationAuthContext {
  return {
    userId,
    credentialId: 'session',
    integrationName: 'TaskTornado Settings',
    credentialType: 'session',
    scopes: [...INTEGRATION_SCOPES],
    channel: 'ui',
  };
}

export async function GET(request: NextRequest) {
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;
  try {
    const data = await getIntegrationService().getPreferences(
      sessionAuth(access.user.id)
    );
    return jsonApiSuccess(data);
  } catch (error) {
    return jsonApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  if (hasForeignOrigin(request)) {
    return NextResponse.json(
      { error: { code: 'forbidden', message: 'Invalid request origin.' } },
      { status: 403 }
    );
  }
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;

  try {
    const body = await readBoundedJson(request, 16_384);
    const updated = await getIntegrationService().updatePreferences(
      sessionAuth(access.user.id),
      body
    );
    return jsonApiSuccess(updated);
  } catch (error) {
    return jsonApiError(error);
  }
}
