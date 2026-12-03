import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  hasForeignOrigin,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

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
    const body = await readBoundedJson(request, 16_384);
    const created = await getIntegrationService().createPersonalAccessToken(
      access.user.id,
      body
    );
    return jsonApiSuccess(created, { status: 201 });
  } catch (error) {
    return jsonApiError(error);
  }
}
