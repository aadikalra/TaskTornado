import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { computePkceS256Challenge, hashToken } from '../tokens.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { CONSENT_VERSION } from '../../legal/eligibility.ts';

function setup() {
  const repo = new MemoryIntegrationRepository();
  let currentNow = new Date('2026-12-02T20:00:00.000Z');
  const service = new IntegrationService(repo, {
    now: () => currentNow,
    rateLimitPerMinute: 100,
    writeRateLimitPerMinute: 50,
  });
  repo.seedProfile({ id: 'user-a', email: 'a@example.com', date_of_birth: '2005-04-10', age_group: 'adult' });
  repo.seedProfile({ id: 'user-b', email: 'b@example.com', date_of_birth: '2005-04-10', age_group: 'adult' });
  return {
    repo,
    service,
    setNow: (iso: string) => {
      currentNow = new Date(iso);
    },
  };
}

test('PAT generation stores only SHA-256 hash, authenticates once created, and enforces expiry & revocation', async () => {
  const { repo, service, setNow } = setup();
  const created = await service.createPersonalAccessToken('user-a', {
    name: 'ChatGPT Dot',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
    expires_in_days: 7,
  });

  assert.ok(created.access_token.startsWith('tt_pat_'));
  const stored = repo.credentials.get(created.credential.id)!;
  assert.notEqual(stored.token_hash, created.access_token);
  assert.equal(stored.token_hash, hashToken(created.access_token));

  const auth = await service.authenticateBearerToken(created.access_token, {
    requiredScopes: ['assignments:read'],
  });
  assert.equal(auth.userId, 'user-a');
  assert.equal(auth.integrationName, 'ChatGPT Dot');

  // Invalid / malformed tokens fail
  await assert.rejects(
    () => service.authenticateBearerToken('not-a-token'),
    (err: any) => err.status === 401 && err.code === 'invalid_token'
  );
  await assert.rejects(
    () => service.authenticateBearerToken('tt_pat_0000000000000000_wrongsecret'),
    (err: any) => err.status === 401 && err.code === 'invalid_token'
  );

  // Expiration enforced
  setNow('2026-12-10T20:00:00.000Z');
  await assert.rejects(
    () => service.authenticateBearerToken(created.access_token),
    (err: any) => err.status === 401 && err.code === 'token_expired'
  );

  // Reset time and test independent revocation
  setNow('2026-12-03T20:00:00.000Z');
  await service.revokeIntegrationCredential('user-a', created.credential.id);
  await assert.rejects(
    () => service.authenticateBearerToken(created.access_token),
    (err: any) => err.status === 401 && err.code === 'token_revoked'
  );
});

test('permission scopes isolate destructive delete and grade scopes from standard assistant tokens', async () => {
  const { service } = setup();
  const assistantPat = await service.createPersonalAccessToken('user-a', {
    name: 'Academic Assistant',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(assistantPat.access_token);

  const cls = await service.createClass(auth, { name: 'AP Precalculus' });
  const hw = await service.createAssignment(auth, {
    class_id: cls.id,
    title: 'Worksheet 1',
    due_date: '2026-12-10',
  });

  // Can complete without delete scope
  const completed = await service.completeAssignment(auth, hw.id);
  assert.equal(completed.completed, true);

  // Cannot delete assignment or read/write grades
  await assert.rejects(
    () => service.deleteAssignment(auth, hw.id),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );
  await assert.rejects(
    () => service.getGradesSummary(auth),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );
  await assert.rejects(
    () => service.updateClassGrade(auth, cls.id, { grade: 95 }),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );
});

test('strict cross-user isolation prevents accessing or mutating another user resources even with exact UUIDs', async () => {
  const { service } = setup();
  const allScopesPatA = await service.createPersonalAccessToken('user-a', {
    name: 'User A Full',
    preset: 'custom',
    scopes: [
      'profile:read',
      'classes:read',
      'classes:write',
      'classes:delete',
      'assignments:read',
      'assignments:write',
      'assignments:complete',
      'assignments:delete',
      'assessments:read',
      'assessments:write',
      'assessments:delete',
      'calendar:read',
      'calendar:write',
      'calendar:delete',
      'grades:read',
      'grades:write',
      'webhooks:read',
      'webhooks:write',
    ],
  });
  const allScopesPatB = await service.createPersonalAccessToken('user-b', {
    name: 'User B Full',
    preset: 'custom',
    scopes: [
      'profile:read',
      'classes:read',
      'classes:write',
      'classes:delete',
      'assignments:read',
      'assignments:write',
      'assignments:complete',
      'assignments:delete',
      'assessments:read',
      'assessments:write',
      'assessments:delete',
      'calendar:read',
      'calendar:write',
      'calendar:delete',
      'grades:read',
      'grades:write',
      'webhooks:read',
      'webhooks:write',
    ],
  });

  const authA = await service.authenticateBearerToken(allScopesPatA.access_token);
  const authB = await service.authenticateBearerToken(allScopesPatB.access_token);

  const clsA = await service.createClass(authA, { name: 'Biology Honors' });
  const hwA = await service.createAssignment(authA, {
    class_id: clsA.id,
    title: 'Private Lab Report',
    due_date: '2026-12-12',
    personal_notes: 'Secret study notes',
  });
  const testA = await service.createAssessment(authA, {
    class_id: clsA.id,
    title: 'Unit 2 BETA',
    assessment_type: 'BETA',
    scheduled_date: '2026-12-15',
  });
  const evA = await service.createCalendarEvent(authA, {
    title: 'Private Study Block',
    start_date: '2026-12-11',
    all_day: true,
  });

  // User B cannot read, update, complete, or delete any of User A's UUIDs
  await assert.rejects(() => service.getClass(authB, clsA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.getAssignment(authB, hwA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.updateAssignment(authB, hwA.id, { title: 'Hacked' }), (e: any) => e.status === 404);
  await assert.rejects(() => service.completeAssignment(authB, hwA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.deleteAssignment(authB, hwA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.getAssessment(authB, testA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.deleteAssessment(authB, testA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.getCalendarEvent(authB, evA.id), (e: any) => e.status === 404);
  await assert.rejects(() => service.deleteCalendarEvent(authB, evA.id), (e: any) => e.status === 404);

  const changesB = await service.getChanges(authB);
  assert.equal(changesB.changes.length, 0);
});

test('launch eligibility checks block under-13, non-US, and unapproved minors', async () => {
  const { repo, service } = setup();
  repo.seedProfile({ id: 'under13', email: 'kid@example.com', date_of_birth: '2016-01-01', age_group: 'under_13' });
  repo.seedProfile({ id: 'non-us', email: 'uk@example.com', country_code: 'GB', date_of_birth: '2004-01-01', age_group: 'adult' });
  repo.seedProfile({ id: 'minor-pending', email: 'teen@example.com', date_of_birth: '2011-01-01', age_group: 'minor', parental_consent_status: 'pending' });
  repo.seedProfile({ id: 'minor-ok', email: 'teenok@example.com', date_of_birth: '2011-01-01', age_group: 'minor', parental_consent_status: 'approved' });
  repo.seedApprovedMinorConsent('minor-ok', CONSENT_VERSION);

  await assert.rejects(() => service.assertAccountEligible('under13'), (e: any) => e.code === 'account_not_eligible');
  await assert.rejects(() => service.assertAccountEligible('non-us'), (e: any) => e.code === 'account_not_eligible');
  await assert.rejects(() => service.assertAccountEligible('minor-pending'), (e: any) => e.code === 'parental_consent_required');
  await service.assertAccountEligible('minor-ok');
});

test('OAuth 2.1 + PKCE (S256) flow enforces verifier, single-use code, refresh rotation, and reuse revocation', async () => {
  const { service } = setup();
  const client = await service.registerOAuthClient({
    client_name: 'ChatGPT Connector',
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    scope: 'profile:read assignments:read assignments:write',
  });

  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk_extra_entropy';
  const challenge = computePkceS256Challenge(verifier);

  const code = await service.createAuthorizationCode('user-a', {
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    response_type: 'code',
    scopes: ['profile:read', 'assignments:read'],
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: 'https://tasktornado.app/api/mcp',
  });

  // Wrong verifier rejected
  await assert.rejects(
    () =>
      service.exchangeAuthorizationCode({
        code,
        client_id: client.client_id,
        redirect_uri: client.redirect_uris[0],
        code_verifier: 'wrong_verifier_with_valid_length_0000000000000000000',
      }),
    (e: any) => e.code === 'invalid_grant'
  );

  // Fresh code exchange succeeds
  const code2 = await service.createAuthorizationCode('user-a', {
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    response_type: 'code',
    scopes: ['profile:read', 'assignments:read'],
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: 'https://tasktornado.app/api/mcp',
  });
  const tokens = await service.exchangeAuthorizationCode({
    code: code2,
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    code_verifier: verifier,
    resource: 'https://tasktornado.app/api/mcp',
  });
  assert.ok(tokens.access_token.startsWith('tt_oat_'));
  assert.ok(tokens.refresh_token.startsWith('tt_ort_'));

  // Code replay rejected
  await assert.rejects(
    () =>
      service.exchangeAuthorizationCode({
        code: code2,
        client_id: client.client_id,
        redirect_uri: client.redirect_uris[0],
        code_verifier: verifier,
      }),
    (e: any) => e.code === 'invalid_grant'
  );

  // Audience binding check
  await assert.rejects(
    () =>
      service.authenticateBearerToken(tokens.access_token, {
        expectedResource: 'https://other.example/mcp',
      }),
    (e: any) => e.status === 403
  );

  // Refresh rotates access + refresh token
  const rotated = await service.refreshOAuthToken({
    refresh_token: tokens.refresh_token,
    client_id: client.client_id,
  });
  assert.notEqual(rotated.access_token, tokens.access_token);
  assert.notEqual(rotated.refresh_token, tokens.refresh_token);

  // Old access token no longer works
  await assert.rejects(
    () => service.authenticateBearerToken(tokens.access_token),
    (e: any) => e.status === 401
  );

  // Reusing the old rotated refresh token revokes the entire credential chain
  await assert.rejects(
    () =>
      service.refreshOAuthToken({
        refresh_token: tokens.refresh_token,
        client_id: client.client_id,
      }),
    (e: any) => e.code === 'invalid_grant'
  );
  await assert.rejects(
    () => service.authenticateBearerToken(rotated.access_token),
    (e: any) => e.status === 401 && e.code === 'token_revoked'
  );
});

test('rate limiting enforces per-credential ceiling and returns Retry-After headers', async () => {
  const repo = new MemoryIntegrationRepository();
  repo.seedProfile({ id: 'u1', email: 'u1@example.com' });
  const service = new IntegrationService(repo, { rateLimitPerMinute: 2 });
  const pat = await service.createPersonalAccessToken('u1', {
    name: 'Rate Test',
    preset: 'read_only',
    scopes: ['profile:read'],
  });

  await service.authenticateBearerToken(pat.access_token);
  await service.authenticateBearerToken(pat.access_token);
  await assert.rejects(
    () => service.authenticateBearerToken(pat.access_token),
    (err: any) =>
      err.status === 429 &&
      err.code === 'rate_limited' &&
      Number(err.headers?.['Retry-After']) >= 1
  );
});

test('narrow assignments:complete, reminders:read preferences, and OAuth deny redirect validation', async () => {
  const { service } = setup();

  const fullPat = await service.createPersonalAccessToken('user-a', {
    name: 'Setup PAT',
    preset: 'custom',
    scopes: ['classes:write', 'assignments:write'],
  });
  const fullAuth = await service.authenticateBearerToken(fullPat.access_token);
  const cls = await service.createClass(fullAuth, { name: 'AP Physics' });
  const hw = await service.createAssignment(fullAuth, {
    class_id: cls.id,
    title: 'Lab 4',
    due_date: '2026-12-12',
  });

  // Token with ONLY assignments:complete can complete/reopen with external_submission_status
  const completeOnlyPat = await service.createPersonalAccessToken('user-a', {
    name: 'Complete Only',
    preset: 'custom',
    scopes: ['assignments:complete'],
  });
  const completeAuth = await service.authenticateBearerToken(
    completeOnlyPat.access_token
  );

  const completed = await service.completeAssignment(completeAuth, hw.id, {
    external_submission_status: 'turned_in',
  });
  assert.equal(completed.completed, true);
  assert.equal(completed.external_submission_status, 'turned_in');

  const reopened = await service.reopenAssignment(completeAuth, hw.id, {
    external_submission_status: 'reclaimed',
  });
  assert.equal(reopened.completed, false);
  assert.equal(reopened.external_submission_status, 'reclaimed');

  await assert.rejects(
    () => service.updateAssignment(completeAuth, hw.id, { title: 'Changed' }),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );
  await assert.rejects(
    () => service.deleteAssignment(completeAuth, hw.id),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );

  // Token with ONLY reminders:read can read preferences; classes:read alone cannot
  const remindersPat = await service.createPersonalAccessToken('user-a', {
    name: 'Reminders Read',
    preset: 'custom',
    scopes: ['reminders:read'],
  });
  const remindersAuth = await service.authenticateBearerToken(
    remindersPat.access_token
  );
  const prefs = await service.getPreferences(remindersAuth);
  assert.ok(prefs.timezone);

  const classesOnlyPat = await service.createPersonalAccessToken('user-a', {
    name: 'Classes Read',
    preset: 'custom',
    scopes: ['classes:read'],
  });
  const classesOnlyAuth = await service.authenticateBearerToken(
    classesOnlyPat.access_token
  );
  await assert.rejects(
    () => service.getPreferences(classesOnlyAuth),
    (err: any) => err.status === 403 && err.code === 'insufficient_scope'
  );

  // OAuth deny redirect validation blocks unregistered redirect URIs and unknown clients
  const client = await service.registerOAuthClient({
    client_name: 'Legit Client',
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    scope: 'profile:read',
  });
  await assert.rejects(
    () =>
      service.validateClientRedirectUri(
        client.client_id,
        'https://evil.example/steal'
      ),
    (err: any) => err.status === 400 && err.code === 'invalid_request'
  );
  await assert.rejects(
    () =>
      service.validateClientRedirectUri(
        'unknown-client',
        client.redirect_uris[0]
      ),
    (err: any) => err.status === 400 && err.code === 'invalid_client'
  );
  const validatedClient = await service.validateClientRedirectUri(
    client.client_id,
    client.redirect_uris[0]
  );
  assert.equal(validatedClient.client_id, client.client_id);
});
