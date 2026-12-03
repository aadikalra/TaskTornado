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
      requiredScopes: ['classes:read'],
    });
    const cls = await getIntegrationService().getClass(auth, id);
    return jsonApiSuccess(cls, { auth, version: cls.version });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['classes:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const ifMatch = parseIfMatchVersion(request.headers.get('if-match'));
    const updated = await getIntegrationService().updateClass(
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
      requiredScopes: ['classes:delete'],
      isWrite: true,
    });
    const res = await getIntegrationService().deleteClass(auth, id);
    return jsonApiSuccess(res, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
