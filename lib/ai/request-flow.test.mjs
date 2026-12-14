import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import { NextRequest } from 'next/server.js';
import ts from 'typescript';
import { z } from 'zod';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// Execute the real server modules with isolated auth/database/provider boundaries.
// No test uses account credentials, external AI requests, or a live database.
async function loadServerModule(path, mocks) {
  const cache = new Map();
  async function dependency(specifier, parent = root) {
    if (mocks[specifier]) {
      const exports = mocks[specifier];
      const module = new SyntheticModule(Object.keys(exports), function () {
        for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
      });
      return module;
    }
    if (specifier.startsWith('node:')) {
      const exports = await import(specifier);
      return new SyntheticModule(Object.keys(exports), function () {
        for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
      });
    }
    let file = specifier.startsWith('@/') ? resolve(root, specifier.slice(2)) : resolve(parent, specifier);
    if (!file.endsWith('.ts')) file += '.ts';
    if (cache.has(file)) return cache.get(file);
    const source = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    const module = new SourceTextModule(source, { identifier: file });
    cache.set(file, module);
    await module.link((child) => dependency(child, dirname(file)));
    return module;
  }
  const module = await dependency(`@/${path}`);
  await module.evaluate();
  return module.namespace;
}

const eligible = { ok: true, user: { id: 'student-1', app_metadata: { plan_tier: 'family' } }, accessToken: 'session-token' };
const credentials = { provider: 'openrouter', model: 'chosen-model', apiKey: 'personal-secret' };
const request = () => new Request('https://tasktornado.test/api/ai', { method: 'POST' });

async function authorizer({ own = false, denied = false, burstDenied = false, brokenKey = false, user = eligible.user } = {}) {
  const calls = [];
  const module = await loadServerModule('lib/ai/http.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/api/request-guard': { guardAiRequest: async () => denied ? { ok: false, response: Response.json({ error: 'Unauthorized' }, { status: 401 }) } : { ...eligible, user } },
    '@/lib/ai/byok': { getAiConnection: async (_userId, purpose) => {
      calls.push(['connection', purpose]);
      if (brokenKey) throw new Error('Save your key again.');
      return { credentials: own ? credentials : undefined };
    } },
    '@/lib/ai/provider-client': { ProviderRequestError: class extends Error {} },
    '@/lib/ai/quota': {
      reserveAiBurst: async () => { calls.push(['burst']); return { allowed: !burstDenied, source: 'database', reason: 'Too many requests.' }; },
      reserveAiQuota: async (...args) => { calls.push(['quota', ...args]); return { allowed: true, source: 'database' }; },
      recordAiUsage: async (...args) => { calls.push(['record', ...args]); },
    },
  });
  return { module, calls };
}

test('personal-key requests bypass daily quota and hosted metrics but retain burst limits', async () => {
  const { module, calls } = await authorizer({ own: true });
  const access = await module.authorizeAiAction(request(), 'quick');
  assert.equal(access.ok, true);
  assert.equal(access.credentials.apiKey, credentials.apiKey);
  assert.equal(access.quota.source, 'personal-key');
  await module.recordRequestAiUsage(access, 'quick', 'chosen-model', 10, 20);
  assert.ok(calls.some(([name]) => name === 'burst'));
  assert.ok(!calls.some(([name]) => name === 'quota' || name === 'record'));
});

test('hosted requests always use free limits even with legacy paid metadata', async () => {
  const { module, calls } = await authorizer();
  const access = await module.authorizeAiAction(request(), 'tutor');
  assert.equal(access.tier, 'free');
  assert.equal(access.credentials, undefined);
  assert.deepEqual(calls.find(([name]) => name === 'quota'), ['quota', 'student-1', 'tutor', 'free', 'session-token', undefined]);
  await module.recordRequestAiUsage(access, 'tutor', 'hosted-model', 10, 20);
  assert.deepEqual(calls.find(([name]) => name === 'record'), ['record', 'tutor', 'hosted-model', 10, 20, 'session-token']);
});

test('hosted daily allowances reserve database quota with the configured limits', async () => {
  const calls = [];
  const module = await loadServerModule('lib/ai/quota.ts', {
    '@/lib/supabase/server': { createClient: async (accessToken) => ({
      rpc: async (name, args) => {
        calls.push({ accessToken, name, args });
        return { data: { allowed: true, remaining: 7 }, error: null };
      },
    }) },
  });
  const result = await module.reserveAiQuota('student-1', 'tutor', 'free', 'session-token');
  assert.equal(result.allowed, true);
  assert.equal(result.source, 'database');
  assert.equal(result.remaining, 7);
  assert.deepEqual(calls, [{
    accessToken: 'session-token',
    name: 'reserve_ai_quota',
    args: { p_action: 'tutor', p_action_limit: 8, p_combined_limit: 25 },
  }]);
});

test('quota authorization uses the authenticated email instead of user-editable metadata', async () => {
  for (const email of ['aadikalra.work@gmail.com', 'other@gmail.com']) {
    const { module, calls } = await authorizer({
      user: { ...eligible.user, email, user_metadata: { email: 'aadikalra.work@gmail.com' } },
    });
    await module.authorizeAiAction(request(), 'tutor');
    assert.deepEqual(calls.find(([name]) => name === 'quota'), [
      'quota', 'student-1', 'tutor', 'free', 'session-token', email,
    ]);
  }
});

test('Aadi receives doubled feature and combined quotas while other accounts retain defaults', async () => {
  const calls = [];
  const module = await loadServerModule('lib/ai/quota.ts', {
    '@/lib/supabase/server': { createClient: async () => ({
      rpc: async (_name, args) => {
        calls.push(args);
        return { data: { allowed: true, remaining: 1 }, error: null };
      },
    }) },
  });
  const config = await loadServerModule('lib/ai/config.ts', {});
  for (const [action, defaultLimit] of Object.entries(config.AI_PLAN_LIMITS.free)) {
    if (action === 'combined') continue;
    for (const [email, multiplier] of [['aadikalra.work@gmail.com', 2], ['other@gmail.com', 1]]) {
      await module.reserveAiQuota('student-1', action, 'free', 'session-token', email);
      assert.deepEqual(calls.at(-1), {
        p_action: action, p_action_limit: defaultLimit * multiplier, p_combined_limit: 25 * multiplier,
      });
    }
  }
});

test('usage summary displays the same account-specific allowances enforced by quota reservations', async () => {
  for (const [email, combined, tutor] of [['aadikalra.work@gmail.com', 50, 16], ['other@gmail.com', 25, 8]]) {
    const module = await loadServerModule('app/api/ai/usage/route.ts', {
      'next/server': { NextResponse: Response },
      '@/lib/api/request-guard': { guardAuthenticatedRequest: async () => ({ ...eligible, user: { ...eligible.user, email } }) },
      '@/lib/ai/byok': {
        readAiSettings: async () => ({ available: true, row: null }),
        summarizeAiSettings: () => ({ mode: 'hosted' }),
      },
      '@/lib/ai/quota': { getFallbackAiUsage: () => ({ combined: 0, actions: {} }) },
      '@/lib/supabase/admin': { supabaseAdmin: { from: () => ({
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: { combined_actions: 3, action_counts: { tutor: 2 } }, error: null }),
      }) } },
    });
    const response = await module.GET(new Request('https://tasktornado.test/api/ai/usage'));
    assert.equal(response.status, 200);
    const summary = await response.json();
    assert.equal(summary.limits.combined, combined);
    assert.equal(summary.limits.tutor, tutor);
    assert.equal(summary.usage.combined, 3);
    assert.equal(summary.usage.actions.tutor, 2);
  }
});

test('hosted requests stop when the database reports a feature or combined daily limit', async () => {
  for (const reason of ['The daily limit for this AI feature has been reached.', 'The combined daily AI limit has been reached.']) {
    const module = await loadServerModule('lib/ai/quota.ts', {
      '@/lib/supabase/server': { createClient: async () => ({
        rpc: async () => ({ data: { allowed: false, reason }, error: null }),
      }) },
    });
    const result = await module.reserveAiQuota('student-1', 'quick', 'free', 'session-token');
    assert.equal(result.allowed, false);
    assert.equal(result.remaining, 0);
    assert.equal(result.source, 'database');
    assert.equal(result.reason, reason);
  }
});

test('personal keys cannot bypass authentication or burst limits', async () => {
  for (const options of [{ own: true, denied: true }, { own: true, burstDenied: true }]) {
    const { module, calls } = await authorizer(options);
    const access = await module.authorizeAiAction(request(), 'quick');
    assert.equal(access.ok, false);
    assert.equal(access.response.status, options.denied ? 401 : 429);
    assert.ok(!calls.some(([name]) => name === 'quota'));
    if (options.denied) assert.equal(calls.length, 0);
  }
});

test('unreadable personal keys fail without reserving free capacity', async () => {
  const { module, calls } = await authorizer({ brokenKey: true });
  const access = await module.authorizeAiAction(request(), 'quick');
  assert.equal(access.response.status, 503);
  assert.ok(!calls.some(([name]) => name === 'quota' || name === 'burst'));
});

test('speech authorization selects the transcription connection separately', async () => {
  const { module, calls } = await authorizer({ own: true });
  await module.authorizeAiAction(request(), 'quick', 'transcription');
  assert.deepEqual(calls[0], ['connection', 'transcription']);
});

async function settingsFixture() {
  let row = null;
  const writes = [];
  const owners = [];
  const admin = { from: () => ({
    select() { return this; },
    eq(_field, id) { owners.push(id); return this; },
    maybeSingle: async () => ({ data: row, error: null }),
    upsert: async (value) => { row = value; writes.push(value); return { error: null }; },
    update: (value) => ({ eq: async (_field, id) => { owners.push(id); row = { ...row, ...value }; return { error: null }; } }),
    delete: () => ({ eq: async (_field, id) => { owners.push(id); row = null; return { error: null }; } }),
  }) };
  const mocks = {
    'next/server': { NextResponse: Response },
    '@/lib/api/request-guard': { guardAuthenticatedRequest: async () => eligible },
    '@/lib/supabase/admin': { supabaseAdmin: admin },
  };
  const module = await loadServerModule('app/api/ai/settings/route.ts', mocks);
  const connection = await loadServerModule('lib/ai/byok.ts', mocks);
  return { module, connection, writes, owners };
}

function settingsRequest(method, body, origin) {
  return new Request('https://tasktornado.test/api/ai/settings', {
    method,
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test('saving, toggling, and deleting a connection never returns secrets and always uses the authenticated account', async () => {
  const previous = process.env.AI_KEY_ENCRYPTION_KEY;
  process.env.AI_KEY_ENCRYPTION_KEY = 'b'.repeat(64);
  try {
    const { module, connection, writes, owners } = await settingsFixture();
    const save = await module.PUT(settingsRequest('PUT', {
      user_id: 'another-account', provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: 'personal-test-secret', enabled: true,
    }));
    assert.equal(save.status, 200);
    const savedText = await save.text();
    assert.ok(!savedText.includes('personal-test-secret'));
    assert.ok(!savedText.includes('encrypted_key'));
    assert.equal(writes[0].user_id, 'student-1');
    assert.ok(!writes[0].encrypted_key.includes('personal-test-secret'));
    assert.equal((await connection.getAiConnection('student-1')).credentials.apiKey, 'personal-test-secret');
    const read = await module.GET(settingsRequest('GET'));
    assert.ok(!(await read.text()).includes('personal-test-secret'));
    await module.PUT(settingsRequest('PUT', { enabled: false }));
    assert.equal((await connection.getAiConnection('student-1')).credentials, undefined);
    await module.PUT(settingsRequest('PUT', { enabled: true }));
    assert.equal((await connection.getAiConnection('student-1')).credentials.apiKey, 'personal-test-secret');
    await module.DELETE(settingsRequest('DELETE'));
    assert.equal((await connection.getAiConnection('student-1')).credentials, undefined);
    assert.ok(owners.every((id) => id === 'student-1'));
  } finally {
    if (previous === undefined) delete process.env.AI_KEY_ENCRYPTION_KEY;
    else process.env.AI_KEY_ENCRYPTION_KEY = previous;
  }
});

test('settings reject cross-origin writes, invalid bodies, and a provider change without a new key', async () => {
  const previous = process.env.AI_KEY_ENCRYPTION_KEY;
  process.env.AI_KEY_ENCRYPTION_KEY = 'b'.repeat(64);
  try {
    const { module } = await settingsFixture();
    assert.equal((await module.PUT(settingsRequest('PUT', {}, 'https://attacker.test'))).status, 403);
    assert.equal((await module.DELETE(settingsRequest('DELETE', undefined, 'https://attacker.test'))).status, 403);
    assert.equal((await module.PUT(settingsRequest('PUT', null))).status, 400);
    assert.equal((await module.PUT(settingsRequest('PUT', { enabled: true }))).status, 400);
    assert.equal((await module.PUT(settingsRequest('PUT', { provider: 'groq', model: 'model', apiKey: 'valid-test-key', enabled: true }))).status, 200);
    assert.equal((await module.PUT(settingsRequest('PUT', { provider: 'openrouter', model: 'model', enabled: true }))).status, 400);
    const raw = new Request('https://tasktornado.test/api/ai/settings', { method: 'PUT', body: '{invalid' });
    assert.equal((await module.PUT(raw)).status, 400);
  } finally {
    if (previous === undefined) delete process.env.AI_KEY_ENCRYPTION_KEY;
    else process.env.AI_KEY_ENCRYPTION_KEY = previous;
  }
});

test('non-Groq connections use hosted speech, and users can disable BYOK after losing the encryption secret', async () => {
  const previous = process.env.AI_KEY_ENCRYPTION_KEY;
  process.env.AI_KEY_ENCRYPTION_KEY = 'b'.repeat(64);
  try {
    const { module, connection } = await settingsFixture();
    await module.PUT(settingsRequest('PUT', { provider: 'openrouter', model: 'model', apiKey: 'valid-test-key', enabled: true }));
    assert.equal((await connection.getAiConnection('student-1', 'transcription')).credentials, undefined);
    delete process.env.AI_KEY_ENCRYPTION_KEY;
    assert.equal((await module.PUT(settingsRequest('PUT', { enabled: false }))).status, 200);
  } finally {
    if (previous === undefined) delete process.env.AI_KEY_ENCRYPTION_KEY;
    else process.env.AI_KEY_ENCRYPTION_KEY = previous;
  }
});

test('connection tests reject foreign origins and use the saved personal key with the shared burst limit', async () => {
  let calls = 0;
  let bursts = 0;
  const module = await loadServerModule('app/api/ai/settings/test/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/api/request-guard': { guardAuthenticatedRequest: async () => eligible },
    '@/lib/ai/byok': { getAiConnection: async () => ({ credentials }) },
    '@/lib/ai/quota': { reserveAiBurst: async () => { bursts++; return { allowed: true }; } },
    '@/lib/ai/provider-client': {
      ProviderRequestError: class extends Error {},
      completeWithPersonalKey: async (options) => { calls++; assert.equal(options.credentials.apiKey, 'personal-secret'); },
    },
  });
  const foreign = new Request('https://tasktornado.test/api/ai/settings/test', { method: 'POST', headers: { Origin: 'https://attacker.test' } });
  assert.equal((await module.POST(foreign)).status, 403);
  assert.equal(calls, 0);
  const valid = new Request('https://tasktornado.test/api/ai/settings/test', { method: 'POST' });
  assert.equal((await module.POST(valid)).status, 200);
  assert.equal(calls, 1);
  assert.equal(bursts, 1);
});

function toolCall(name, args, id = name) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

async function chatFixture(messages, respond, { model, personality, websiteTestReschedule } = {}) {
  const calls = [];
  let reads = 0;
  const module = await loadServerModule('app/api/ai/route.ts', {
    'next/server': { NextResponse: Response },
    'zod': { z },
    '@/lib/ai/groq': {
      GroqRequestError: class extends Error {},
      normalizeGroqMessages: (items, prompt) => items || [{ role: 'user', content: prompt }],
      checkTeenSafety: async () => ({ safe: true }),
      completeWithFallback: async (options) => {
        calls.push(options);
        return { model: 'test-model', content: '', toolCalls: [], usage: {}, ...await respond(options, calls.length) };
      },
    },
    '@/lib/ai/http': {
      authorizeAiAction: async () => eligible,
      recordRequestAiUsage: async () => {},
      aiProviderErrorResponse: () => null,
      createSseResponse: (events) => new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      textEvents: (content) => [{ response: content, done: false }, { done: true }],
    },
    '@/lib/ai/school-data': { getBoundedSchoolData: async () => {
      reads++;
      return JSON.stringify({ classes: [{ name: 'Biology' }, { name: 'English' }], homework: [], tests: [] });
    } },
    '@/lib/supabase/server': { createClient: async () => ({ from: () => ({ select() { return this; }, eq() { return this; }, limit: async () => ({ data: [{ name: 'Biology' }, { name: 'English' }] }) }) }) },
  });
  const request = new NextRequest('https://tasktornado.test/api/ai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, model, websiteTestReschedule }),
  });
  if (personality !== undefined) request.cookies.set('aiPersonality', personality);
  const response = await module.POST(request);
  const body = await response.text();
  const events = response.ok ? body.split('\n\n').filter(Boolean).map((line) => JSON.parse(line.slice('data: '.length))) : [];
  return { response, body, events, calls, reads, content: events.map((event) => event.response || '').join('') };
}

test('Aurora uses the saved personality for Quick and Deep replies, with a safe default for unknown values', async () => {
  for (const [model, content] of [['quick', 'hi'], ['tutor', 'Explain gravity']]) {
    const result = await chatFixture([{ role: 'user', content }], async ({ action, messages }) => {
      assert.equal(action, model);
      assert.match(messages[0].content, /Be concise and use plain language/);
      return { content: 'Test reply.' };
    }, { model, personality: 'efficient' });
    assert.equal(result.response.status, 200);
  }

  const result = await chatFixture([{ role: 'user', content: 'hi' }], async ({ messages }) => {
    assert.doesNotMatch(messages[0].content, /student-facing reply|unexpected cookie text/);
    return { content: 'Hi!' };
  }, { personality: 'unexpected cookie text' });
  assert.equal(result.response.status, 200);
});

test('greetings get a natural text response without exposing clarification or action tools', async () => {
  for (const content of ['hi', 'Hey, Aurora! 👋', 'thank you']) {
    const result = await chatFixture([{ role: 'user', content }], async (options) => {
      assert.equal(options.tools, undefined);
      assert.equal(options.toolChoice, 'none');
      return { content: 'Hi!' };
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.content, 'Hi!');
    assert.ok(!result.events.some((event) => event.toolCall));
  }
});

test('an unsolicited greeting menu is rejected even if the model invents a tool call', async () => {
  const result = await chatFixture([{ role: 'user', content: 'hi' }], async (_options, step) => step === 1 ? {
    toolCalls: [toolCall('ask_user_question', { question: 'Hi! How can I help you today?', options: ['Add homework', 'Add a test'], missing_detail: 'Choose a task.' })],
  } : { content: 'Hey!' });
  assert.equal(result.content, 'Hey!');
  assert.equal(result.calls.length, 2);
  assert.ok(!result.events.some((event) => event.toolCall === 'ask_user_question'));
  assert.ok(!result.body.includes('study summary'));
});

test('a generic action menu is rejected for an answerable explanation request', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Explain photosynthesis' }], async (options, step) => {
    if (step === 1) return { toolCalls: [toolCall('ask_user_question', { question: 'What would you like to do?', options: ['Add homework', 'Plan a study session'], missing_detail: 'Choose an activity.' })] };
    assert.ok(!options.tools?.some((tool) => tool.function.name === 'ask_user_question'));
    return { content: 'Photosynthesis converts light energy into chemical energy.' };
  });
  assert.ok(result.content.startsWith('Photosynthesis'));
  assert.ok(!result.events.some((event) => event.toolCall === 'ask_user_question'));
});

test('genuine missing-class clarification is shown once and saved as the assistant text', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Add my chapter 5 worksheet' }], async () => ({
    toolCalls: [toolCall('ask_user_question', {
      question: 'Which class is the chapter 5 worksheet for?', options: ['Biology', 'English'],
      missing_detail: 'The worksheet has no class, and the student has multiple enrolled classes.',
    })],
  }));
  assert.equal(result.calls.length, 1);
  assert.equal(result.content, 'Which class is the chapter 5 worksheet for?');
  assert.equal(result.events.filter((event) => event.toolCall === 'ask_user_question').length, 1);
  assert.ok(!result.body.includes('study summary'));
});

test('a short clarification answer uses the preceding question to complete the task', async () => {
  const result = await chatFixture([
    { role: 'user', content: 'Add my chapter 5 worksheet' },
    { role: 'assistant', content: 'Which class is the chapter 5 worksheet for?' },
    { role: 'user', content: 'Biology' },
  ], async (options) => {
    assert.ok(options.tools?.some((tool) => tool.function.name === 'add_homework'));
    assert.ok(options.messages.some((message) => message.content === 'Which class is the chapter 5 worksheet for?'));
    return { toolCalls: [toolCall('add_homework', { title: 'Chapter 5 worksheet', className: 'Biology' })] };
  });
  assert.equal(result.calls.length, 1);
  assert.ok(result.events.some((event) => event.toolCall === 'add_homework'));
  assert.ok(!result.events.some((event) => event.toolCall === 'ask_user_question'));
});

test('available school data is retrieved before asking a clarification', async () => {
  const result = await chatFixture([{ role: 'user', content: 'What classes am I enrolled in?' }], async (_options, step) => step === 1 ? {
    toolCalls: [
      toolCall('get_school_data', {}),
      toolCall('ask_user_question', { question: 'Which class do you mean?', options: ['Biology', 'English'], missing_detail: 'The class name is missing.' }),
    ],
  } : { content: 'You are enrolled in Biology and English.' });
  assert.equal(result.reads, 1);
  assert.equal(result.content, 'You are enrolled in Biology and English.');
  assert.ok(!result.events.some((event) => event.toolCall === 'ask_user_question'));
});

test('a complete action takes precedence over an optional preference question', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Make flashcards about photosynthesis' }], async () => ({
    toolCalls: [
      toolCall('ask_user_question', { question: 'What difficulty would you prefer?', options: ['Easy', 'Hard'], missing_detail: 'Difficulty preference.' }),
      toolCall('start_flashcards', { topic: 'Photosynthesis', flashcards: [{ front: 'What is chlorophyll?', back: 'A pigment that absorbs light.' }] }),
    ],
  }));
  assert.equal(result.calls.length, 1);
  assert.ok(result.events.some((event) => event.toolCall === 'start_flashcards'));
  assert.ok(!result.events.some((event) => event.toolCall === 'ask_user_question'));
  assert.equal(result.content, 'Your flashcards are ready.');
});

test('empty responses report a failure instead of claiming a study summary exists', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Explain gravity' }], async () => ({}));
  assert.equal(result.response.status, 502);
  assert.ok(!result.body.includes('study summary'));
});

test('assignment management can follow a targeted school lookup and is prepared without claiming persistence', async () => {
  const homeworkId = '11111111-1111-4111-8111-111111111111';
  const operations = [{ action: 'edit', homeworkId, updates: { dueDate: '2026-10-27', priority: 'high' } }];
  const result = await chatFixture([{ role: 'user', content: 'Move my Biology lab report to Tuesday and mark it high priority' }], async (options, step) => {
    assert.ok(options.tools?.some((tool) => tool.function.name === 'manage_assignments'));
    if (step === 1) return { toolCalls: [toolCall('get_school_data', { homeworkSearch: 'lab report' })] };
    return { content: 'I already updated it!', toolCalls: [toolCall('manage_assignments', { operations }, 'manage-1')] };
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.reads, 1);
  assert.equal(result.calls.length, 2);
  assert.deepEqual(result.events.find((item) => item.toolCall === 'get_school_data').toolArgs, { homeworkSearch: 'lab report' });
  const event = result.events.find((item) => item.toolCall === 'manage_assignments');
  assert.equal(event.toolCallId, 'manage-1');
  assert.deepEqual(event.toolArgs, { operations });
  assert.equal(result.content, 'Updating your assignments…');
  assert.ok(!result.body.includes('I already updated it!'));
});

test('multiple assignment-management calls retain distinct identities', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Delete my Biology lab report and mark my English essay complete' }], async () => ({
    toolCalls: [
      toolCall('manage_assignments', { operations: [{ action: 'delete', homeworkId: '11111111-1111-4111-8111-111111111111' }] }, 'delete-1'),
      toolCall('manage_assignments', { operations: [{ action: 'edit', homeworkId: '22222222-2222-4222-8222-222222222222', updates: { completed: true } }] }, 'edit-1'),
    ],
  }));
  assert.deepEqual(result.events.filter((event) => event.toolCall === 'manage_assignments').map((event) => event.toolCallId), ['delete-1', 'edit-1']);
});

test('invalid assignment mutations are rejected instead of being passed to the app', async () => {
  const result = await chatFixture([{ role: 'user', content: 'Change my Biology homework deadline' }], async (_options, step) => step === 1 ? {
    toolCalls: [toolCall('manage_assignments', { operations: [{ action: 'edit', homeworkId: '11111111-1111-4111-8111-111111111111', updates: { dueDate: '2026-02-30' } }] })],
  } : { content: 'What date should I move it to?' });
  assert.equal(result.response.status, 200);
  assert.ok(!result.events.some((event) => event.toolCall === 'manage_assignments'));
  assert.equal(result.content, 'What date should I move it to?');
});

test('targeted assignment lookups keep user scoping and return stable assignment/class IDs', async () => {
  const filters = [];
  const classId = '33333333-3333-4333-8333-333333333333';
  const homeworkId = '11111111-1111-4111-8111-111111111111';
  const rows = {
    classes: [{ id: classId, name: 'Biology' }],
    homework: [{ id: homeworkId, title: 'Lab_100% report', class_id: classId, due_date: '2026-10-27', description: 'Review the results.', completed: false, priority: 'high' }],
    tests: [],
  };
  const module = await loadServerModule('lib/ai/school-data.ts', {
    '@/lib/supabase/server': { createClient: async (token) => {
      assert.equal(token, 'session-token');
      return { from: (table) => ({
        select() { return this; },
        eq(column, value) { filters.push([table, column, value]); return this; },
        ilike(column, value) { filters.push([table, column, value]); return this; },
        order() { return this; },
        limit: async () => ({ data: rows[table] }),
      }) };
    } },
    '@/lib/ai/school-percentages': { getClassGradePercentage: () => undefined, getScorePercentage: () => undefined },
  });
  const data = JSON.parse(await module.getBoundedSchoolData('student-1', 'session-token', 'Lab_100%'));
  assert.deepEqual(filters, [
    ['homework', 'user_id', 'student-1'],
    ['homework', 'title', '%Lab\\_100\\%%'],
    ['classes', 'user_id', 'student-1'],
    ['tests', 'user_id', 'student-1'],
  ]);
  assert.equal(data.homework[0].id, homeworkId);
  assert.equal(data.homework[0].classId, classId);
  assert.equal(data.classes[0].id, classId);
  assert.equal(data.homework[0].description, 'Review the results.');
});

test('stale add_homework replay is blocked when follow-up requests adding a test', async () => {
  const result = await chatFixture([
    { role: 'user', content: 'Add biology workbook page 80 due tomorrow high priority' },
    { role: 'assistant', content: 'Added homework “Workbook page 80” to Biology (due Nov 27, high priority).' },
    { role: 'user', content: 'I have a test on the human brain next Wednesday for my biology class, could you add that also' },
  ], async (options, step) => {
    if (step === 1) {
      return {
        toolCalls: [toolCall('add_homework', {
          title: 'Workbook page 80',
          className: 'Biology',
          dueDate: '2026-11-27',
          priority: 'high',
        }, 'stale-hw-1')],
      };
    }
    assert.ok(!options.tools?.some((tool) => tool.function.name === 'add_homework'));
    assert.ok(options.tools?.some((tool) => tool.function.name === 'add_test'));
    return {
      toolCalls: [toolCall('add_test', {
        title: 'Human Brain Test',
        className: 'Biology',
        date: '2026-12-02',
        testType: 'exam',
      }, 'test-1')],
    };
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.calls.length, 2);
  assert.ok(!result.events.some((event) => event.toolCall === 'add_homework'));
  const addTestEvent = result.events.find((event) => event.toolCall === 'add_test');
  assert.ok(addTestEvent);
  assert.equal(addTestEvent.toolArgs.title, 'Human Brain Test');
});

test('stale add_homework replay is blocked on breakdown requests so Aurora responds in text', async () => {
  const result = await chatFixture([
    { role: 'user', content: 'Add biology workbook page 80' },
    { role: 'assistant', content: 'Added homework “Workbook page 80” to Biology (due Nov 27, high priority).' },
    { role: 'user', content: 'Break the assignment down into manageable steps' },
  ], async (options, step) => {
    if (step === 1) {
      return {
        toolCalls: [toolCall('add_homework', {
          title: 'Workbook page 80',
          className: 'Biology',
          dueDate: '2026-11-27',
          priority: 'high',
        }, 'stale-hw-2')],
      };
    }
    assert.ok(!options.tools?.some((tool) => tool.function.name === 'add_homework'));
    return { content: 'Step 1: Skim the workbook questions and gather your biology notes.' };
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.calls.length, 2);
  assert.ok(!result.events.some((event) => event.toolCall === 'add_homework'));
  assert.ok(result.content.startsWith('Step 1:'));
});

test('invalid empty add_homework tool calls are rejected instead of forwarded to the app', async () => {
  const result = await chatFixture([
    { role: 'user', content: 'Add homework' },
  ], async (_options, step) => step === 1
    ? { toolCalls: [toolCall('add_homework', {})] }
    : { content: 'What assignment would you like me to add?' });
  assert.equal(result.response.status, 200);
  assert.ok(!result.events.some((event) => event.toolCall === 'add_homework'));
  assert.equal(result.content, 'What assignment would you like me to add?');
});

test('transcription burst limits are isolated from chat burst limits and allow up to 10 recordings per minute', async () => {
  let rpcCalls = 0;
  const module = await loadServerModule('lib/ai/quota.ts', {
    '@/lib/supabase/server': { createClient: async () => ({
      rpc: async (name) => {
        rpcCalls++;
        assert.equal(name, 'reserve_ai_burst');
        return { data: { allowed: true, remaining: 3 }, error: null };
      },
    }) },
  });

  for (let i = 0; i < 10; i++) {
    const res = await module.reserveAiBurst('voice-student-1', 'session-token', 'transcription');
    assert.equal(res.allowed, true);
  }
  assert.equal(rpcCalls, 0);

  const blocked = await module.reserveAiBurst('voice-student-1', 'session-token', 'transcription');
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason, /voice recordings/);

  const chatBurst = await module.reserveAiBurst('voice-student-1', 'session-token', 'chat');
  assert.equal(chatBurst.allowed, true);
  assert.equal(rpcCalls, 1);
});

const rescheduleMessages = [{ role: 'user', content: 'Move my Biology Unit 3 Test from June 10 to June 12, 2030.' }];
const rescheduleArgs = {
  title: 'Unit 3 Test', className: 'Biology', currentDate: '2030-06-10', newDate: '2030-06-12',
};

test('test rescheduling requires the exact website opt-in and leaves the legacy prompt and add tool unchanged', async () => {
  const respond = () => ({ content: 'I need the current test date.' });
  const legacy = await chatFixture(rescheduleMessages, respond);
  const falseOptIn = await chatFixture(rescheduleMessages, respond, { websiteTestReschedule: 'true' });
  assert.equal(falseOptIn.calls[0].messages[0].content, legacy.calls[0].messages[0].content);
  assert.deepEqual(falseOptIn.events, legacy.events);
  assert.ok(legacy.calls[0].tools.some(tool => tool.function.name === 'add_test'));
  assert.ok(!legacy.calls[0].tools.some(tool => tool.function.name === 'update_test'));

  const inventedEdit = await chatFixture(rescheduleMessages, (_, step) => step === 1
    ? { toolCalls: [toolCall('update_test', rescheduleArgs)] } : respond());
  assert.ok(!inventedEdit.events.some(event => event.toolCall === 'update_test'));

  const create = await chatFixture([{ role: 'user', content: 'Add a Biology test' }], respond, { websiteTestReschedule: true });
  assert.ok(create.calls[0].tools.some(tool => tool.function.name === 'add_test'));
  assert.ok(!create.calls[0].tools.some(tool => tool.function.name === 'update_test'));
});

test('a website edit emits one pending event and suppresses model confirmation and add fallbacks', async () => {
  const result = await chatFixture(rescheduleMessages, () => ({
    content: 'Saved!',
    toolCalls: [
      toolCall('add_test', { title: 'Unit 3 Test', className: 'Biology' }),
      toolCall('update_test', rescheduleArgs, 'edit-1'),
    ],
  }), { websiteTestReschedule: true });
  assert.ok(result.calls[0].tools.some(tool => tool.function.name === 'update_test'));
  assert.ok(!result.calls[0].tools.some(tool => tool.function.name === 'add_test'));
  assert.match(result.calls[0].messages[0].content, /Never fall back to any add tool/);
  assert.deepEqual(result.events.filter(event => event.toolCall), [{
    toolCall: 'update_test', toolCallId: 'edit-1', toolArgs: rescheduleArgs, done: false,
  }]);
  assert.equal(result.content, 'Review the proposed test date.');
});

test('malformed, unavailable, duplicate and replayed edit proposals produce no mutation events', async () => {
  const valid = toolCall('update_test', rescheduleArgs);
  const add = toolCall('add_test', { title: 'Unit 3 Test', className: 'Biology' });
  const cases = [
    [rescheduleMessages, [{ ...valid, function: { ...valid.function, arguments: '{' } }, add]],
    [rescheduleMessages, [toolCall('update_test', { ...rescheduleArgs, newDate: '2030-02-29' }), add]],
    [rescheduleMessages, [toolCall('update_test', { ...rescheduleArgs, testTime: '09:00' }), add]],
    [rescheduleMessages, [valid, { ...valid, id: 'duplicate' }, add]],
    [rescheduleMessages, [add]],
    [[{ role: 'user', content: 'Move my Biology test to June 12 at 4 PM.' }], [valid, add]],
    [[...rescheduleMessages, { role: 'assistant', content: 'Rescheduling your test…' },
      { role: 'user', content: 'What should I study?' }], [valid, add]],
    [[...rescheduleMessages, { role: 'assistant', content: 'Review the proposed test date.' },
      { role: 'user', content: 'Yes' }], [valid, add]],
  ];
  for (const [messages, toolCalls] of cases) {
    const result = await chatFixture(messages, () => ({ content: 'Saved!', toolCalls }), { websiteTestReschedule: true });
    assert.equal(result.events.filter(event => event.toolCall).length, 0);
    assert.match(result.content, /exact title and new date/);
  }
});

async function rescheduleReviewModule() {
  const review = await loadServerModule('lib/ai/website-test-reschedule.ts', { zod: { z } });
  const { readChatEvents } = await loadServerModule('lib/ai/chat-stream.ts', {});
  return { ...review, readWebsiteChatEvents: response => review.deferWebsiteChatCompletion(readChatEvents(response)) };
}

async function collectTestEdits(readEvents, body) {
  const edits = [];
  let done = false;
  for await (const event of readEvents(new Response(body))) {
    if (event.toolCall === 'update_test') edits.push({ id: event.toolCallId, args: event.toolArgs });
    if (event.done) done = true;
  }
  assert.ok(done);
  return edits;
}

const personalClass = { id: 'bio', name: 'Biology', user_id: 'student-1' };
const personalTest = {
  id: 'test-1', title: 'Unit 3 Test', classId: 'bio', user_id: 'student-1',
  testDate: '2030-06-10', testTime: '09:00:00', status: 'upcoming', notes: 'Keep these notes',
  updated_at: '2030-05-01T00:00:00Z',
};
function scheduleFixture(updateTest, tests = [personalTest], classes = [personalClass]) {
  return { userId: 'student-1', tests: { tests, updateTest }, classes: { classes } };
}

test('streamed invented dates and selectors only produce inert app-owned proposals until review', async () => {
  const { proposeTestReschedule, readWebsiteChatEvents } = await rescheduleReviewModule();
  const writes = [];
  const otherTest = { ...personalTest, id: 'test-2', title: 'Unit 4 Test' };
  const schedule = scheduleFixture(async (...args) => { writes.push(args); }, [personalTest, otherTest]);
  const proposed = { ...rescheduleArgs, title: ' unit 4 TEST ', newDate: '2030-06-19' };
  const { body } = await chatFixture(rescheduleMessages, () => ({
    content: 'Saved June 19. Yes!',
    toolCalls: [toolCall('update_test', proposed, 'invented')],
  }), { websiteTestReschedule: true });
  const events = await collectTestEdits(readWebsiteChatEvents, body);
  const review = proposeTestReschedule(events, schedule, schedule, '2030-06-01', true);
  assert.equal(review.status, 'review');
  assert.equal(review.title, 'Unit 4 Test');
  assert.equal(review.className, 'Biology');
  assert.equal(review.currentDate, '2030-06-10');
  assert.equal(review.newDate, '2030-06-19');
  assert.deepEqual(writes, []);

  review.cancel();
  assert.equal(await review.confirm(schedule, '2030-06-01'), undefined);
  assert.equal(proposeTestReschedule(events, schedule, schedule, '2030-06-01', false).status, 'error');
  assert.equal(proposeTestReschedule([...events, ...events], schedule, schedule, '2030-06-01', true).status, 'error');
  const lateEvent = { toolCall: 'update_test', toolCallId: 'late', toolArgs: proposed };
  await assert.rejects(
    collectTestEdits(readWebsiteChatEvents, body + `data: ${JSON.stringify(lateEvent)}\n\n`),
    /after the reply ended/,
  );
  assert.deepEqual(writes, []);
});

test('confirmed route proposal awaits the editor and writes the exact reviewed patch once', async () => {
  const { proposeTestReschedule, readWebsiteChatEvents } = await rescheduleReviewModule();
  const writes = [];
  let finish;
  const persistence = new Promise(resolve => { finish = resolve; });
  const schedule = scheduleFixture((...args) => { writes.push(args); return persistence; });
  const { body } = await chatFixture(rescheduleMessages, () => ({
    toolCalls: [toolCall('update_test', rescheduleArgs)],
  }), { websiteTestReschedule: true });
  const events = await collectTestEdits(readWebsiteChatEvents, body);
  const today = '2030-06-01';
  const review = proposeTestReschedule(events, schedule, schedule, today, true);
  assert.equal(review.status, 'review');
  assert.equal(writes.length, 0);

  let settled = false;
  const pending = review.confirm(schedule, today).then(result => {
    settled = true;
    return result;
  });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(await review.confirm(schedule, today), undefined);
  assert.deepEqual(writes, [['test-1', { testDate: '2030-06-12' }]]);
  finish();
  assert.deepEqual(await pending, { status: 'success', text: 'Your test was rescheduled to 2030-06-12.' });
  assert.equal(await review.confirm(schedule, today), undefined);
  const replay = proposeTestReschedule(events, schedule, schedule, today, true);
  assert.equal((await replay.confirm(schedule, today)).status, 'error');
  const updated = scheduleFixture(schedule.tests.updateTest, [{ ...personalTest, testDate: '2030-06-12' }]);
  const noOp = proposeTestReschedule([{ id: 'new', args: { ...rescheduleArgs, currentDate: undefined } }], updated, updated, today, true);
  assert.match(noOp.text, /already scheduled/);
  assert.equal(writes.length, 1);
});

test('confirmed review awaits failure and a second click cannot retry a failed write', async () => {
  const { proposeTestReschedule } = await rescheduleReviewModule();
  let rejectWrite;
  let writes = 0;
  const schedule = scheduleFixture(() => {
    writes++;
    return new Promise((_, reject) => { rejectWrite = reject; });
  });
  const review = proposeTestReschedule([{ id: 'edit', args: rescheduleArgs }], schedule, schedule, '2030-06-01', true);
  assert.equal(review.status, 'review');
  let settled = false;
  const pending = review.confirm(schedule, '2030-06-01').then(result => {
    settled = true;
    return result;
  });
  await Promise.resolve();
  assert.equal(settled, false);
  rejectWrite(new Error('Synthetic write failure'));
  const result = await pending;
  assert.equal(result.status, 'error');
  assert.match(result.text, /couldn’t confirm/);
  assert.equal(await review.confirm(schedule, '2030-06-01'), undefined);
  assert.equal(writes, 1);
});

test('missing, ambiguous, changed, unavailable and nonpersonal targets never write', async () => {
  const { proposeTestReschedule } = await rescheduleReviewModule();
  let writes = 0;
  const make = (tests, classes) => scheduleFixture(async () => { writes++; }, tests, classes);
  const initial = make();
  const sharedClass = { ...personalClass, id: 'shared', is_shared: true };
  const ambiguous = make([personalTest, { ...personalTest, id: 'test-2', classId: 'shared', user_id: 'other' }], [personalClass, sharedClass]);
  const shared = make([{ ...personalTest, classId: 'shared' }], [sharedClass]);
  const imported = make([{ ...personalTest, source_provider: 'canvas' }]);
  const unowned = make([{ ...personalTest, user_id: 'other' }]);
  const taken = make([{ ...personalTest, status: 'taken' }]);
  const missing = make([]);
  const cases = [
    [initial, initial, { ...rescheduleArgs, title: 'Unit 3' }, true, /couldn’t find/],
    [ambiguous, ambiguous, { ...rescheduleArgs, className: undefined }, true, /More than one/],
    [initial, missing, rescheduleArgs, true, /unavailable or changed/],
    [initial, make([{ ...personalTest, testTime: '10:00:00' }]), rescheduleArgs, true, /unavailable or changed/],
    [initial, { ...initial, userId: 'other' }, rescheduleArgs, true, /unavailable or changed/],
    [initial, make([personalTest], []), rescheduleArgs, true, /unavailable or changed/],
    [initial, initial, rescheduleArgs, false, /unavailable or changed/],
    [shared, shared, rescheduleArgs, true, /upcoming personal/],
    [imported, imported, rescheduleArgs, true, /upcoming personal/],
    [unowned, unowned, rescheduleArgs, true, /upcoming personal/],
    [taken, taken, rescheduleArgs, true, /upcoming personal/],
    [initial, initial, { ...rescheduleArgs, newDate: '2030-05-31' }, true, /future date/],
    [initial, initial, { ...rescheduleArgs, classId: 'bio' }, true, /exact title and new date/],
    [initial, initial, { ...rescheduleArgs, newDate: '2030-06-12\n' }, true, /exact title and new date/],
  ];
  for (const [atSend, latest, args, active, expected] of cases) {
    const result = proposeTestReschedule([{ id: 'edit', args }], atSend, latest, '2030-06-01', active);
    assert.equal(result.status, 'error');
    assert.match(result.text, expected);
  }
  assert.equal(writes, 0);
});


test('confirmation rechecks identity, exact snapshot, uniqueness, eligibility and the local date', async () => {
  const { proposeTestReschedule } = await rescheduleReviewModule();
  let writes = 0;
  const make = (tests, classes) => scheduleFixture(async () => { writes++; }, tests, classes);
  const initial = make();
  const cases = [
    [make([]), '2030-06-01'],
    [make([{ ...personalTest, id: 'replacement' }]), '2030-06-01'],
    [make([{ ...personalTest, title: 'UNIT 3 TEST' }]), '2030-06-01'],
    [make([{ ...personalTest, version: 2 }]), '2030-06-01'],
    [make([{ ...personalTest, testDate: '2030-06-12' }]), '2030-06-01'],
    [make([personalTest, { ...personalTest, id: 'duplicate' }]), '2030-06-01'],
    [make([personalTest], [{ ...personalClass, name: 'BIOLOGY' }]), '2030-06-01'],
    [make([personalTest], [{ ...personalClass, is_shared: true }]), '2030-06-01'],
    [{ ...initial, userId: 'other' }, '2030-06-01'],
    [initial, '2030-06-11'],
  ];
  for (const [latest, today] of cases) {
    const review = proposeTestReschedule([{ id: 'edit', args: rescheduleArgs }], initial, initial, '2030-06-01', true);
    assert.equal(review.status, 'review');
    assert.equal((await review.confirm(latest, today)).status, 'error');
  }
  assert.equal(writes, 0);
});
