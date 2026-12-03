import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['webhooks:write'],
      isWrite: true,
    });
    const data = await getIntegrationService().testWebhook(auth, id);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
