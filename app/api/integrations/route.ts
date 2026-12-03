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
    const data = await getIntegrationService().listIntegrationsOverview(
      access.user.id
    );
    return jsonApiSuccess(data);
  } catch (error) {
    return jsonApiError(error);
  }
}
