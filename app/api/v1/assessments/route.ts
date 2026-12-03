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
      requiredScopes: ['assessments:read'],
    });
    const sp = new URL(request.url).searchParams;
    const data = await getIntegrationService().listAssessments(auth, {
      class_id: sp.get('class_id'),
      status: sp.get('status'),
      assessment_type: sp.get('assessment_type'),
      date_after: sp.get('date_after'),
      date_before: sp.get('date_before'),
      tomorrow: sp.get('tomorrow'),
      upcoming_only: sp.get('upcoming_only'),
      preparation_status: sp.get('preparation_status'),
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
      requiredScopes: ['assessments:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const service = getIntegrationService();
    const idempotencyKey = request.headers.get('idempotency-key');
    const result = await service.executeIdempotent(
      auth,
      'POST',
      '/api/v1/assessments',
      idempotencyKey,
      body,
      201,
      async () => {
        const assessment = await service.createAssessment(auth, body);
        return { status: 201, body: assessment };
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
