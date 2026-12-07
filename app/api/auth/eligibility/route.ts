import { NextRequest, NextResponse } from 'next/server';

import { guardAuthenticatedRequest } from '@/lib/api/request-guard';

export async function GET(request: NextRequest) {
  const access = await guardAuthenticatedRequest(request, {
    limit: 120,
    windowMs: 60_000,
  });
  if (!access.ok) return access.response;

  return NextResponse.json({
    eligible: true,
    userId: access.user.id,
    hasAuroraPro: access.user.app_metadata.plan_tier === 'pro',
  }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

