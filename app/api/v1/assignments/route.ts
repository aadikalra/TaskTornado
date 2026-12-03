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
      requiredScopes: ['assignments:read'],
    });
    const sp = new URL(request.url).searchParams;
    const data = await getIntegrationService().listAssignments(auth, {
      class_id: sp.get('class_id'),
      completed: sp.get('completed'),
      priority: sp.get('priority'),
      assignment_type: sp.get('assignment_type'),
      source: sp.get('source'),
      due_after: sp.get('due_after'),
      due_before: sp.get('due_before'),
      updated_since: sp.get('updated_since'),
      due_within_minutes: sp.get('due_within_minutes'),
      include_overdue: sp.get('include_overdue'),
      search: sp.get('search'),
      cursor: sp.get('cursor'),
      limit: sp.get('limit'),
    });
    return jsonApiSuccess(data, { auth });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateIntegrationRequest(request, {
      requiredScopes: ['assignments:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const service = getIntegrationService();
    const idempotencyKey = request.headers.get('idempotency-key');
    const result = await service.executeIdempotent(
      auth,
      'POST',
      '/api/v1/assignments',
      idempotencyKey,
      body,
      201,
      async () => {
        const assignment = await service.createAssignment(auth, body);
        return { status: 201, body: assignment };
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
