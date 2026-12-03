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
      anyOfScopes: [
        'classes:read',
        'assignments:read',
        'assessments:read',
        'calendar:read',
      ],
    });
    const sp = new URL(request.url).searchParams;
    const daysAheadParam = sp.get('days_ahead');
    const includeCompleted = sp.get('include_completed') === 'true';
    const data = await getIntegrationService().getOverview(auth, {
      daysAhead: daysAheadParam ? Number(daysAheadParam) : undefined,
      includeCompleted,
    });
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
