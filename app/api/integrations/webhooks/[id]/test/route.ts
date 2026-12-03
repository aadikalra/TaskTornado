import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  hasForeignOrigin,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';
import { INTEGRATION_SCOPES } from '@/lib/integrations/scopes';
import type { IntegrationAuthContext } from '@/lib/integrations/types';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  if (hasForeignOrigin(request)) {
    return NextResponse.json(
      { error: { code: 'forbidden', message: 'Invalid request origin.' } },
      { status: 403 }
    );
  }
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;

  try {
    const { id } = await context.params;
    const data = await getIntegrationService().testWebhook(
      {
        userId: access.user.id,
        credentialId: 'session',
        integrationName: 'TaskTornado Settings',
        credentialType: 'session',
        scopes: [...INTEGRATION_SCOPES],
        channel: 'ui',
      },
      id
    );
    return jsonApiSuccess(data);
  } catch (error) {
    return jsonApiError(error);
  }
}
