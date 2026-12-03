import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['calendar:read'],
    });
    const sp = new URL(request.url).searchParams;
    const data = await getIntegrationService().getUnifiedCalendar(auth, {
      start_date: sp.get('start_date'),
      end_date: sp.get('end_date'),
    });
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
