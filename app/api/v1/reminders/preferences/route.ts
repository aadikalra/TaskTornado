import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['reminders:read'],
    });
    const data = await getIntegrationService().getReminderPreferences(auth);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['reminders:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const data = await getIntegrationService().updateReminderPreferences(
      auth,
      body
    );
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
