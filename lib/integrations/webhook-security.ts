import { createHmac, timingSafeEqual } from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { IntegrationError } from './errors.ts';

export const WEBHOOK_EVENT_TYPES = [
  'assignment.created',
  'assignment.updated',
  'assignment.completed',
  'assignment.reopened',
  'assignment.deleted',
  'assessment.created',
  'assessment.updated',
  'assessment.deleted',
  'class.created',
  'class.updated',
  'class.deleted',
  'calendar.event.created',
  'calendar.event.updated',
  'calendar.event.deleted',
  'integration.webhook.test',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export type DnsLookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const version = net.isIP(clean);
  if (version === 0) return true;

  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    // 0.0.0.0/8 (this network), 10.0.0.0/8 (RFC1918), 100.64.0.0/10 (CGNAT)
    if (a === 0 || a === 10 || (a === 100 && b >= 64 && b <= 127)) return true;
    // 127.0.0.0/8 (loopback), 169.254.0.0/16 (link-local / cloud metadata)
    if (a === 127 || (a === 169 && b === 254)) return true;
    // 172.16.0.0/12 (RFC1918), 192.0.0.0/24, 192.0.2.0/24, 192.168.0.0/16
    if (
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
    // 198.18.0.0/15 (benchmarking), 198.51.100.0/24, 203.0.113.0/24, 224+/4 multicast & reserved
    if (
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && parts[2] === 100) ||
      (a === 203 && b === 0 && parts[2] === 113) ||
      a >= 224
    ) {
      return true;
    }
    return false;
  }

  // IPv6 checks
  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('::ffff:')) {
    const mappedV4 = clean.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) return isPrivateOrReservedIp(mappedV4);
  }
  // fc00::/7 (Unique Local Addresses)
  if (/^f[cd][0-9a-f]{2}:/i.test(clean)) return true;
  // fe80::/10 (Link-local)
  if (/^fe[89ab][0-9a-f]:/i.test(clean)) return true;
  // ff00::/8 (Multicast)
  if (clean.startsWith('ff')) return true;

  return false;
}

export async function validateWebhookUrl(
  rawUrl: string,
  options: {
    lookup?: DnsLookupFn;
    skipDnsResolution?: boolean;
  } = {}
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Webhook URL is not a valid URL.',
    });
  }

  if (parsed.protocol !== 'https:') {
    throw new IntegrationError({
      status: 400,
      code: 'ssrf_blocked',
      message: 'Webhook URLs must use HTTPS.',
    });
  }

  if (parsed.username || parsed.password) {
    throw new IntegrationError({
      status: 400,
      code: 'ssrf_blocked',
      message: 'Webhook URLs must not contain embedded credentials.',
    });
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.arpa')
  ) {
    throw new IntegrationError({
      status: 400,
      code: 'ssrf_blocked',
      message: 'Webhook destination hostname is not allowed.',
    });
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new IntegrationError({
        status: 400,
        code: 'ssrf_blocked',
        message: 'Webhook destination IP address is private or reserved.',
      });
    }
    return parsed;
  }

  if (!options.skipDnsResolution) {
    const lookupFn: DnsLookupFn =
      options.lookup ?? ((host) => dns.lookup(host, { all: true }));
    let records: Array<{ address: string; family: number }>;
    try {
      records = await lookupFn(hostname);
    } catch {
      throw new IntegrationError({
        status: 400,
        code: 'ssrf_blocked',
        message: 'Webhook hostname could not be resolved.',
      });
    }

    if (!records.length) {
      throw new IntegrationError({
        status: 400,
        code: 'ssrf_blocked',
        message: 'Webhook hostname resolved to no addresses.',
      });
    }

    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new IntegrationError({
          status: 400,
          code: 'ssrf_blocked',
          message: 'Webhook hostname resolves to a private or reserved network address.',
        });
      }
    }
  }

  return parsed;
}

export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const signedContent = `${timestampSeconds}.${rawBody}`;
  const digest = createHmac('sha256', secret)
    .update(signedContent, 'utf8')
    .digest('hex');
  return `t=${timestampSeconds},v1=${digest}`;
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
  options: {
    nowSeconds?: number;
    toleranceSeconds?: number;
  } = {}
): boolean {
  if (!signatureHeader || !secret) return false;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const toleranceSeconds = options.toleranceSeconds ?? 300;

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const [key, value] = part.trim().split('=');
    if (!key || !value) continue;
    if (key === 't') {
      const parsedTs = Number(value);
      if (Number.isInteger(parsedTs) && parsedTs > 0) {
        timestamp = parsedTs;
      }
    } else if (key === 'v1' && /^[a-f0-9]{64}$/i.test(value)) {
      signatures.push(value.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;

  const expectedHex = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'hex');
    return (
      sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)
    );
  });
}

export type WebhookDispatchAttempt = {
  attempt: number;
  status: 'delivered' | 'failed';
  response_status: number | null;
  duration_ms: number;
  error_message: string | null;
};

export async function deliverSignedWebhook(options: {
  url: string;
  secret: string;
  eventId: string;
  eventType: WebhookEventType;
  payload: Record<string, unknown>;
  fetcher?: typeof fetch;
  lookup?: DnsLookupFn;
  skipDnsResolution?: boolean;
  maxAttempts?: number;
  timeoutMs?: number;
}): Promise<WebhookDispatchAttempt[]> {
  const fetcher = options.fetcher ?? fetch;
  const maxAttempts = Math.min(3, Math.max(1, options.maxAttempts ?? 3));
  const timeoutMs = options.timeoutMs ?? 5000;
  const attempts: WebhookDispatchAttempt[] = [];

  await validateWebhookUrl(options.url, {
    lookup: options.lookup,
    skipDnsResolution: options.skipDnsResolution,
  });

  const envelope = {
    id: options.eventId,
    type: options.eventType,
    created_at: new Date().toISOString(),
    data: options.payload,
  };
  const rawBody = JSON.stringify(envelope);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const start = Date.now();
    const timestampSeconds = Math.floor(start / 1000);
    const signature = signWebhookPayload(
      rawBody,
      options.secret,
      timestampSeconds
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetcher(options.url, {
        method: 'POST',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'TaskTornado-Webhooks/1.0',
          'X-TaskTornado-Event-Id': options.eventId,
          'X-TaskTornado-Event': options.eventType,
          'X-TaskTornado-Timestamp': String(timestampSeconds),
          'X-TaskTornado-Signature': signature,
          'X-TaskTornado-Delivery-Attempt': String(attempt),
        },
        body: rawBody,
      });

      const durationMs = Date.now() - start;
      if (response.ok) {
        attempts.push({
          attempt,
          status: 'delivered',
          response_status: response.status,
          duration_ms: durationMs,
          error_message: null,
        });
        return attempts;
      }

      attempts.push({
        attempt,
        status: 'failed',
        response_status: response.status,
        duration_ms: durationMs,
        error_message: `HTTP ${response.status}`,
      });

      // Do not retry 4xx client errors except 408 / 429
      if (
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 408 &&
        response.status !== 429
      ) {
        return attempts;
      }
    } catch (err) {
      attempts.push({
        attempt,
        status: 'failed',
        response_status: null,
        duration_ms: Date.now() - start,
        error_message:
          err instanceof Error ? err.message.slice(0, 200) : 'Network error',
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return attempts;
}
