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

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['assignments:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const ifMatch = parseIfMatchVersion(request.headers.get('if-match'));
    const service = getIntegrationService();
    const idempotencyKey = request.headers.get('idempotency-key');
    const result = await service.executeIdempotent(
      auth,
      'POST',
      '/api/v1/assignments/upsert',
      idempotencyKey,
      body,
      200,
      async () => {
        const out = await service.upsertExternalAssignment(auth, body, ifMatch);
        return {
          status: out.action === 'created' ? 201 : 200,
          body: out,
        };
      }
    );
    return jsonApiSuccess(result.body, {
      status: result.status,
      auth,
      version: result.body.assignment.version,
      replayed: result.replayed,
    });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
