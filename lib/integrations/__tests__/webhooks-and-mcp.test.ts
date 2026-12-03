import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { isPrivateOrReservedIp, signWebhookPayload, validateWebhookUrl, verifyWebhookSignature } from '../webhook-security.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { buildOpenApiSpec } from '../openapi.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { handleMcpJsonRpc } from '../../mcp/server.ts';

test('webhook SSRF protection blocks HTTP, localhost, private/metadata IPs, and DNS resolving to internal IPs', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

  await assert.rejects(
    () => validateWebhookUrl('http://agent.example.com/hook', { skipDnsResolution: true }),
    (e: any) => e.code === 'ssrf_blocked'
  );
  await assert.rejects(
    () => validateWebhookUrl('https://localhost/hook', { skipDnsResolution: true }),
    (e: any) => e.code === 'ssrf_blocked'
  );
  await assert.rejects(
    () => validateWebhookUrl('https://169.254.169.254/latest/meta-data', { skipDnsResolution: true }),
    (e: any) => e.code === 'ssrf_blocked'
  );
  await assert.rejects(
    () =>
      validateWebhookUrl('https://rebind.attacker.example/hook', {
        lookup: async () => [{ address: '10.20.30.40', family: 4 }],
      }),
    (e: any) => e.code === 'ssrf_blocked'
  );

  const valid = await validateWebhookUrl('https://agent.example.com/hook', {
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
  });
  assert.equal(valid.hostname, 'agent.example.com');
});

test('webhook HMAC-SHA256 signature verification enforces valid signatures and rejects tampering & replays', async () => {
  const payload = JSON.stringify({ id: 'evt-1', type: 'assignment.created' });
  const secret = 'tt_whsec_test_secret_value';
  const nowSec = 1_700_000_000;
  const sig = signWebhookPayload(payload, secret, nowSec);

  assert.equal(
    verifyWebhookSignature(payload, sig, secret, { nowSeconds: nowSec + 10 }),
    true
  );
  // Tampered body fails
  assert.equal(
    verifyWebhookSignature(payload + ' ', sig, secret, { nowSeconds: nowSec + 10 }),
    false
  );
  // Replay outside 300s tolerance window fails
  assert.equal(
    verifyWebhookSignature(payload, sig, secret, { nowSeconds: nowSec + 600 }),
    false
  );
});

test('webhook delivery signs requests and logs attempts without leaking secrets', async () => {
  const previousKey = process.env.INTEGRATION_ENCRYPTION_KEY;
  process.env.INTEGRATION_ENCRYPTION_KEY = 'b'.repeat(64);
  try {
    const repo = new MemoryIntegrationRepository();
    repo.seedProfile({ id: 'u1', email: 'u1@example.com' });

    const deliveredRequests: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const headers: Record<string, string> = {};
      if (init?.headers && typeof init.headers === 'object') {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          headers[k] = v;
        }
      }
      deliveredRequests.push({
        url: String(input),
        headers,
        body: String(init?.body || ''),
      });
      return new Response('ok', { status: 200 });
    };

    const service = new IntegrationService(repo, {
      fetcher: mockFetch,
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });

    const pat = await service.createPersonalAccessToken('u1', {
      name: 'Webhook Owner',
      preset: 'custom',
      scopes: ['classes:write', 'assignments:write', 'webhooks:read', 'webhooks:write'],
    });
    const auth = await service.authenticateBearerToken(pat.access_token);

    const createdWh = await service.createWebhook(auth, {
      name: 'Agent Hook',
      url: 'https://agent.example.com/webhooks/tasktornado',
      events: ['assignment.created'],
    });
    assert.ok(createdWh.signing_secret.startsWith('tt_whsec_'));

    const cls = await service.createClass(auth, { name: 'Physics' });
    await service.createAssignment(auth, {
      class_id: cls.id,
      title: 'Trigger Hook Task',
      due_date: '2026-12-12',
    });

    assert.equal(deliveredRequests.length, 1);
    const req = deliveredRequests[0];
    assert.equal(
      verifyWebhookSignature(
        req.body,
        req.headers['X-TaskTornado-Signature'],
        createdWh.signing_secret
      ),
      true
    );

    const logs = await service.listWebhookDeliveries(auth, createdWh.webhook.id);
    assert.equal(logs.items.length, 1);
    assert.equal(logs.items[0].status, 'delivered');
  } finally {
    if (previousKey === undefined) delete process.env.INTEGRATION_ENCRYPTION_KEY;
    else process.env.INTEGRATION_ENCRYPTION_KEY = previousKey;
  }
});

test('MCP Streamable HTTP server exposes scope-filtered tools with annotations and executes structured calls', async () => {
  const repo = new MemoryIntegrationRepository();
  repo.seedProfile({ id: 'u1', email: 'u1@example.com' });
  const service = new IntegrationService(repo);

  const pat = await service.createPersonalAccessToken('u1', {
    name: 'ChatGPT MCP',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token, {
    channel: 'mcp',
  });

  // 1. initialize
  const initRes = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25' },
  });
  assert.equal(initRes.status, 200);
  assert.equal((initRes.body?.result as any).protocolVersion, '2025-11-25');

  // 2. tools/list excludes delete_* and get_grades_summary for academic_assistant
  const listRes = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
  });
  const tools = (listRes.body?.result as any).tools as Array<any>;
  const toolNames = tools.map((t) => t.name);
  assert.ok(toolNames.includes('get_academic_overview'));
  assert.ok(toolNames.includes('upsert_external_assignment'));
  assert.ok(!toolNames.includes('delete_assignment'));
  assert.ok(!toolNames.includes('get_grades_summary'));

  const overviewTool = tools.find((t) => t.name === 'get_academic_overview');
  assert.equal(overviewTool.annotations.readOnlyHint, true);
  assert.equal(overviewTool.annotations.destructiveHint, false);

  // 3. Calling delete_assignment directly fails scope enforcement
  const deniedCall = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'delete_assignment',
      arguments: { assignment_id: '11111111-1111-4111-8111-111111111111' },
    },
  });
  assert.equal((deniedCall.body?.result as any).isError, true);

  // 4. Create class + upsert external assignment via MCP tools/call
  const clsCall = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'create_class',
      arguments: { name: 'AP Chemistry' },
    },
  });
  const clsData = (clsCall.body?.result as any).structuredContent;
  assert.ok(clsData.id);

  const upsertCall = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'upsert_external_assignment',
      arguments: {
        source_provider: 'google_classroom',
        external_id: 'chem_lab_1',
        class_id: clsData.id,
        title: 'Titration Lab',
        due_date: '2026-12-17',
        due_time: '12:35',
        due_timezone: 'America/Los_Angeles',
      },
    },
  });
  const upsertResult = (upsertCall.body?.result as any).structuredContent;
  assert.equal(upsertResult.action, 'created');
  assert.equal(upsertResult.assignment.due_at, '2026-12-17T20:35:00.000Z');

  // 5. Validation errors return clear tool error instead of crashing
  const invalidCall = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'get_assignment',
      arguments: { assignment_id: 'not-a-uuid' },
    },
  });
  assert.equal((invalidCall.body?.result as any).isError, true);

  // 6. Notification returns 202 with null body
  const notifRes = await handleMcpJsonRpc(service, auth, {
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  assert.equal(notifRes.status, 202);
  assert.equal(notifRes.body, null);
});

test('OpenAPI 3.1.0 spec covers all core REST API endpoints and security schemes', () => {
  const spec = buildOpenApiSpec('https://tasktornado.app');
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(spec.paths['/overview']);
  assert.ok(spec.paths['/assignments/upsert']);
  assert.ok(spec.paths['/assessments']);
  assert.ok(spec.paths['/changes']);
  assert.ok(spec.paths['/webhooks']);
  assert.ok(spec.components.securitySchemes.bearerAuth);
  assert.ok(spec.components.securitySchemes.oauth2Pkce);
});
