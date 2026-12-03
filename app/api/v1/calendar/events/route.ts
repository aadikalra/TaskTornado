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
      requiredScopes: ['calendar:read'],
    });
    const sp = new URL(request.url).searchParams;
    const data = await getIntegrationService().listCalendarEvents(auth, {
      start_date: sp.get('start_date'),
      end_date: sp.get('end_date'),
      class_id: sp.get('class_id'),
      event_type: sp.get('event_type'),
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
      requiredScopes: ['calendar:write'],
      isWrite: true,
    });
    const body = await readBoundedJson(request);
    const service = getIntegrationService();
    const idempotencyKey = request.headers.get('idempotency-key');
    const result = await service.executeIdempotent(
      auth,
      'POST',
      '/api/v1/calendar/events',
      idempotencyKey,
      body,
      201,
      async () => {
        const ev = await service.createCalendarEvent(auth, body);
        return { status: 201, body: ev };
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
