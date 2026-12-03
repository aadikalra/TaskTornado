import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { addLocalDays, isValidTimeZone, localDateTimeToUtc, normalizeDeadlineInput, todayInTimeZone } from '../timezone.ts';

test('December 17 at 12:35 PM America/Los_Angeles resolves accurately across UTC and PST (-08:00)', async () => {
  const zoned = localDateTimeToUtc('2026-12-17', '12:35', 'America/Los_Angeles');
  assert.equal(zoned.utcIso, '2026-12-17T20:35:00.000Z');
  assert.equal(zoned.localIso, '2026-12-17T12:35:00-08:00');
  assert.equal(zoned.offset, '-08:00');

  const repo = new MemoryIntegrationRepository();
  repo.seedProfile({ id: 'u1', email: 'u1@example.com' });
  const service = new IntegrationService(repo, {
    now: () => new Date('2026-12-17T19:35:00.000Z'), // 11:35 AM PST -> 60m before 12:35 PM PST
  });
  const pat = await service.createPersonalAccessToken('u1', {
    name: 'TZ Agent',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);
  const cls = await service.createClass(auth, { name: 'Physics' });

  const created = await service.createAssignment(auth, {
    class_id: cls.id,
    title: 'Lab Report',
    due_date: '2026-12-17',
    due_time: '12:35',
    due_timezone: 'America/Los_Angeles',
  });

  assert.equal(created.due_date_only, false);
  assert.equal(created.due_date, '2026-12-17');
  assert.equal(created.due_time, '12:35:00');
  assert.equal(created.due_timezone, 'America/Los_Angeles');
  assert.equal(created.due_at, '2026-12-17T20:35:00.000Z');
  assert.equal(created.due_at_local, '2026-12-17T12:35:00-08:00');
  assert.equal(created.minutes_until_due, 60);
  assert.equal(created.urgency_bucket, 'within_1h');
});

test('date-only deadlines never shift into previous or next calendar days', () => {
  const normalized = normalizeDeadlineInput(
    { due_date: '2026-12-17' },
    'America/Los_Angeles'
  );
  assert.equal(normalized.due_date_only, true);
  assert.equal(normalized.due_date_local, '2026-12-17');
  assert.equal(normalized.due_time_local, null);
  assert.equal(normalized.due_at, null);
  // Noon UTC keeps legacy calendar-day code on Dec 17 across UTC-11 through UTC+11
  assert.equal(normalized.due_date_iso, '2026-12-17T12:00:00.000Z');
  // Effective deadline for escalation is 23:59:59 local Pacific (07:59:59Z next day)
  assert.equal(normalized.effective_due_at, '2026-12-18T07:59:59.000Z');
});

test('DST transitions (PDT summer, spring-forward gap, fall-back overlap) resolve deterministically', () => {
  // Summer PDT (-07:00)
  const summer = localDateTimeToUtc('2026-07-15', '12:35', 'America/Los_Angeles');
  assert.equal(summer.offset, '-07:00');
  assert.equal(summer.utcIso, '2026-07-15T19:35:00.000Z');
  assert.equal(summer.localIso, '2026-07-15T12:35:00-07:00');

  // Spring forward: 2026-03-08 02:30 does not exist in America/Los_Angeles (jumps 01:59 -> 03:00 PDT)
  const springForward = localDateTimeToUtc('2026-03-08', '02:30', 'America/Los_Angeles');
  assert.equal(springForward.localIso.startsWith('2026-03-08T03:30:00-07:00'), true);

  // Fall back: 2026-11-01 01:30 occurs twice; remains on 2026-11-01 without day drift
  const fallBack = localDateTimeToUtc('2026-11-01', '01:30', 'America/Los_Angeles');
  assert.equal(fallBack.localIso.startsWith('2026-11-01T01:30:00'), true);

  // Evening local date check: 6 PM Pacific on Dec 2 is Dec 3 in UTC, but local date is Dec 2
  const sixPmPacific = new Date('2026-12-03T02:00:00.000Z');
  assert.equal(todayInTimeZone('America/Los_Angeles', sixPmPacific), '2026-12-02');
  assert.equal(addLocalDays('2026-12-02', 1), '2026-12-03');
  assert.equal(isValidTimeZone('America/Los_Angeles'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
});
