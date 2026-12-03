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
    const sp = new URL(request.url).searchParams;
    const win = sp.get('window_minutes');
    const data = await getIntegrationService().listReminders(auth, {
      windowMinutes: win ? Number(win) : undefined,
    });
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['reminders:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const created = await getIntegrationService().upsertReminderRule(auth, body);
    return jsonApiSuccess(created, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
