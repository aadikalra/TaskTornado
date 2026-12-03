import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateIntegrationRequest,
  getIntegrationService,
  jsonApiError,
  readBoundedJson,
} from '@/lib/integrations/http';
import { handleMcpJsonRpc } from '@/lib/mcp/server';

export const runtime = 'nodejs';

const ALLOWED_CROSS_SITE_ORIGINS = new Set([
  'https://chatgpt.com',
  'https://chat.openai.com',
  'https://claude.ai',
]);

function isOriginAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  if (origin === new URL(request.url).origin) return true;
  return ALLOWED_CROSS_SITE_ORIGINS.has(origin);
}

export async function POST(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: 'Origin header not allowed.' },
      },
      { status: 403 }
    );
  }

  try {
    const auth = await authenticateIntegrationRequest(request, {
      channel: 'mcp',
    });
    const body = await readBoundedJson(request, 65_536);
    const protocolHeader = request.headers.get('mcp-protocol-version');
    const result = await handleMcpJsonRpc(
      getIntegrationService(),
      auth,
      body,
      protocolHeader
    );

    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
      'MCP-Protocol-Version': result.protocolVersion,
      ...(auth.rateLimitHeaders || {}),
    };

    if (result.status === 202 || result.body === null) {
      return new NextResponse(null, { status: 202, headers });
    }

    return NextResponse.json(result.body, {
      status: result.status,
      headers,
    });
  } catch (error) {
    return jsonApiError(error, new URL(request.url).origin);
  }
}

export async function GET() {
  return NextResponse.json(
    {
      error: {
        code: 'method_not_allowed',
        message: 'Use HTTP POST with JSON-RPC 2.0 payloads on /api/mcp.',
      },
    },
    { status: 405, headers: { Allow: 'POST, OPTIONS' } }
  );
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get('origin');
  const headers: Record<string, string> = {
    Allow: 'POST, OPTIONS',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, MCP-Protocol-Version, Accept',
  };
  if (origin && isOriginAllowed(request)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return new NextResponse(null, { status: 204, headers });
}
