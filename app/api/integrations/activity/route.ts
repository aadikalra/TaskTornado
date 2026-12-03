import { NextRequest } from 'next/server';
import {
  authenticateSessionRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const access = await authenticateSessionRequest(request);
  if (!access.ok) return access.response;

  try {
    const sp = new URL(request.url).searchParams;
    const credentialId = sp.get('credential_id') || undefined;
    const limit = sp.get('limit') ? Math.min(100, Math.max(1, Number(sp.get('limit')))) : 50;
    const items = await getIntegrationService().listActivity(
      access.user.id,
      credentialId,
      limit
    );
    return jsonApiSuccess({ items });
  } catch (error) {
    return jsonApiError(error);
  }
}
