export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtUnix: number;
  retryAfterSeconds: number;
};

export interface RateLimiterBackend {
  consume(
    bucket: string,
    limit: number,
    windowSeconds: number
  ): Promise<RateLimitResult>;
}

export class MemoryRateLimiter implements RateLimiterBackend {
  private readonly windows = new Map<
    string,
    { windowStartEpoch: number; count: number }
  >();

  async consume(
    bucket: string,
    limit: number,
    windowSeconds: number
  ): Promise<RateLimitResult> {
    const nowSec = Math.floor(Date.now() / 1000);
    const windowStartEpoch =
      Math.floor(nowSec / windowSeconds) * windowSeconds;
    const resetAtUnix = windowStartEpoch + windowSeconds;
    const existing = this.windows.get(bucket);

    if (!existing || existing.windowStartEpoch !== windowStartEpoch) {
      this.windows.set(bucket, { windowStartEpoch, count: 1 });
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - 1),
        resetAtUnix,
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAtUnix,
        retryAfterSeconds: Math.max(1, resetAtUnix - nowSec),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - existing.count),
      resetAtUnix,
      retryAfterSeconds: 0,
    };
  }
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetAtUnix),
  };
  if (!result.allowed) {
    headers['Retry-After'] = String(result.retryAfterSeconds);
  }
  return headers;
}
