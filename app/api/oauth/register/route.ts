import { NextRequest } from 'next/server';
import {
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
  readBoundedJson,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await readBoundedJson(request, 16_384);
    const registered = await getIntegrationService().registerOAuthClient(body);
    return jsonApiSuccess(registered, { status: 201 });
  } catch (error) {
    return jsonApiError(error);
  }
}
