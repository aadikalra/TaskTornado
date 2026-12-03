import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  extractBearerToken,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
} from '@/lib/integrations/http';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const service = getIntegrationService();
    const token = extractBearerToken(request);
    if (token) {
      const auth = await authenticateIntegrationRequest(request);
      const data = await service.getCapabilities(auth);
      return jsonApiSuccess(data, { auth });
    }
    const data = await service.getCapabilities();
    return jsonApiSuccess(data);
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
