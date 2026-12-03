import { NextRequest } from 'next/server';
import {
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    const contentType = request.headers.get('content-type') || '';
    let token = '';
    if (contentType.includes('application/json')) {
      const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
      token = typeof parsed.token === 'string' ? parsed.token : '';
    } else {
      token = new URLSearchParams(raw).get('token') || '';
    }
    if (token) {
      await getIntegrationService().revokeOAuthToken(token);
    }
    return jsonApiSuccess({ revoked: true });
  } catch (error) {
    return jsonApiError(error);
  }
}
