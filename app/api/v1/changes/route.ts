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
        'profile:read',
        'classes:read',
        'assignments:read',
        'assessments:read',
        'calendar:read',
        'reminders:read',
      ],
    });
    const sp = new URL(request.url).searchParams;
    const data = await getIntegrationService().getChanges(auth, {
      cursor: sp.get('cursor'),
      since: sp.get('since'),
      types: sp.get('types'),
      limit: sp.get('limit'),
    });
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
