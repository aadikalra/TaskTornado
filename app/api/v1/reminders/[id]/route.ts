import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['reminders:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const updated = await getIntegrationService().updateReminderRule(
      auth,
      id,
      body
    );
    return jsonApiSuccess(updated, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['reminders:write'],
      isWrite: true,
    });
    const res = await getIntegrationService().deleteReminderRule(auth, id);
    return jsonApiSuccess(res, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
