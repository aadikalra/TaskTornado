import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';
import { buildOpenApiSpec } from '@/lib/integrations/openapi';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const origin = new URL(request.url).origin;
    return jsonApiSuccess(buildOpenApiSpec(origin));
  } catch (error) {
    return jsonApiError(error);
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204 });
}
