import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';
import { parseIfMatchVersion } from '@/lib/integrations/pagination';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['calendar:read'],
    });
    const ev = await getIntegrationService().getCalendarEvent(auth, id);
    return jsonApiSuccess(ev, { auth, version: ev.version });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['calendar:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const ifMatch = parseIfMatchVersion(request.headers.get('if-match'));
    const updated = await getIntegrationService().updateCalendarEvent(
      auth,
      id,
      body,
      ifMatch
    );
    return jsonApiSuccess(updated, { auth, version: updated.version });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['calendar:delete'],
      isWrite: true,
    });
    const res = await getIntegrationService().deleteCalendarEvent(auth, id);
    return jsonApiSuccess(res, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
