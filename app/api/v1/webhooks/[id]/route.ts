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

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['webhooks:read'],
    });
    const data = await getIntegrationService().getWebhook(auth, id);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['webhooks:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const data = await getIntegrationService().updateWebhook(auth, id, body);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['webhooks:write'],
      isWrite: true,
    });
    const data = await getIntegrationService().deleteWebhook(auth, id);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
