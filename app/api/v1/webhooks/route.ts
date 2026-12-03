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
      requiredScopes: ['webhooks:read'],
    });
    const data = await getIntegrationService().listWebhooks(auth);
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['webhooks:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const created = await getIntegrationService().createWebhook(auth, body);
    return jsonApiSuccess(created, { status: 201, auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
