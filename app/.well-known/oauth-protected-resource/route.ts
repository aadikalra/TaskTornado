import { NextRequest, NextResponse } from 'next/server';
import { INTEGRATION_SCOPES } from '@/lib/integrations/scopes';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  return NextResponse.json(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      scopes_supported: [...INTEGRATION_SCOPES],
      bearer_methods_supported: ['header'],
      resource_documentation: `${origin}/developers`,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    }
  );
}
