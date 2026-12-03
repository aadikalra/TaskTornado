import { NextRequest } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  jsonApiSuccess,
  readOptionalJson,
} from '@/lib/integrations/http';
import { parseIfMatchVersion } from '@/lib/integrations/pagination';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const auth = await authenticateIntegrationRequest(request, {
      anyOfScopes: ['assignments:complete', 'assignments:write'],
      isWrite: true,
    });
    const body = await readOptionalJson(request);
    const ifMatch = parseIfMatchVersion(request.headers.get('if-match'));
    const service = getIntegrationService();
    const idempotencyKey = request.headers.get('idempotency-key');
    const result = await service.executeIdempotent(
      auth,
      'POST',
      `/api/v1/assignments/${id}/complete`,
      idempotencyKey,
      body,
      200,
      async () => {
        const assignment = await service.completeAssignment(
          auth,
          id,
          body,
          ifMatch
        );
        return { status: 200, body: assignment };
      }
    );
    return jsonApiSuccess(result.body, {
      status: result.status,
      auth,
      version: result.body.version,
      replayed: result.replayed,
    });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}
