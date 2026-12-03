import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  hasForeignOrigin,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: NextRequest, context: RouteContext) {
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
    const revoked = await getIntegrationService().revokeIntegrationCredential(
      access.user.id,
      id
    );
    return jsonApiSuccess({ credential: revoked });
  } catch (error) {
    return jsonApiError(error);
  }
}
