import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';

test('cursor pagination iterates all assignments with zero duplicates or skips', async () => {
  const repo = new MemoryIntegrationRepository();
  repo.seedProfile({ id: 'u1', email: 'u1@example.com' });
  const service = new IntegrationService(repo);
  const pat = await service.createPersonalAccessToken('u1', {
    name: 'Pager',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);
  const cls = await service.createClass(auth, { name: 'Chemistry' });

  for (let i = 1; i <= 7; i += 1) {
    await service.createAssignment(auth, {
      class_id: cls.id,
      title: `Task ${i}`,
      due_date: `2026-12-0${i}`,
    });
  }

  const seenIds: string[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const page = await service.listAssignments(auth, { cursor, limit: 3 });
    pages += 1;
    seenIds.push(...page.items.map((x) => x.id));
    cursor = page.pagination.next_cursor ?? undefined;
  } while (cursor);

  assert.equal(pages, 3);
  assert.equal(seenIds.length, 7);
  assert.equal(new Set(seenIds).size, 7);
});

test('end-to-end autonomous agent hourly synchronization simulation covers Scenarios A through F', async () => {
  const repo = new MemoryIntegrationRepository();
  let currentNow = new Date('2026-12-02T17:00:00-08:00'); // 5 PM Pacific
  const service = new IntegrationService(repo, {
    now: () => currentNow,
  });

  repo.seedProfile({ id: 'aadi', email: 'aadi@example.com' });
  const pat = await service.createPersonalAccessToken('aadi', {
    name: 'Personal ChatGPT Dot',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);

  // Seed initial classes
  const precalc = await service.createClass(auth, {
    name: 'AP Precalculus',
    source_provider: 'google_classroom',
    external_id: 'gcr_precalc',
  });
  const bio = await service.createClass(auth, { name: 'Biology' });
  const spanish = await service.createClass(auth, { name: 'Spanish 3' });
  const english = await service.createClass(auth, { name: 'English 11' });

  const existingEssay = await repo.createAssignment(
    'aadi',
    {
      class_id: english.id,
      title: 'English Essay',
      description: 'Argumentative essay final draft',
      personal_notes: null,
      due_date: '2026-12-04T12:00:00.000Z',
      due_date_only: true,
      due_date_local: '2026-12-04',
      due_time_local: null,
      due_timezone: 'America/Los_Angeles',
      priority: 'high',
      assignment_type: 'essay',
      estimated_minutes: 60,
      completed: false,
      completed_at: null,
      pinned: false,
      links: [],
      subtasks: [],
      source_provider: 'manual',
      external_id: null,
      external_account_id: null,
      external_course_id: null,
      external_url: null,
      last_synced_at: null,
      external_updated_at: null,
      sync_status: 'synced',
      external_submission_status: 'unknown',
    },
    { actor: 'user' }
  );

  // --- Hour 1 (5:00 PM): Scenario A (Classroom discovery) + Scenario B (After-school chat) + Scenario E (Manual personal homework) ---
  const hour1Upsert = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'gcr_cw_1',
    external_course_id: 'gcr_precalc',
    title: 'Logarithms Problem Set',
    description: 'Odd problems 1-25',
    due_date: '2026-12-05',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    external_url: 'https://classroom.google.com/c/precalc/a/1',
    external_submission_status: 'not_submitted',
  });
  assert.equal(hour1Upsert.action, 'created');

  // Scenario B: "Biology Beta next Thursday, Spanish workbook page 42 tomorrow, and I finished my English essay."
  await service.createAssessment(auth, {
    class_id: bio.id,
    title: 'Biology Unit 4 Beta',
    assessment_type: 'BETA',
    scheduled_date: '2026-12-03',
    topics: ['Mitosis', 'Meiosis'],
    study_materials: ['https://example.com/bio-flashcards'],
  });
  await service.createAssignment(auth, {
    class_id: spanish.id,
    title: 'Spanish Workbook Page 42',
    due_date: '2026-12-03',
  });
  await service.completeAssignment(auth, existingEssay.id);

  // Scenario E: Student manually creates personal homework in TaskTornado (no external_id)
  const manualHomework = await repo.createAssignment(
    'aadi',
    {
      class_id: precalc.id,
      title: 'Review formulas on index cards',
      description: null,
      personal_notes: 'Personal flashcard prep',
      due_date: '2026-12-02T23:59:00.000Z',
      due_date_only: false,
      due_date_local: '2026-12-02',
      due_time_local: '18:30:00',
      due_timezone: 'America/Los_Angeles',
      priority: 'medium',
      assignment_type: 'practice',
      estimated_minutes: 20,
      completed: false,
      completed_at: null,
      pinned: true,
      links: [],
      subtasks: [],
      source_provider: 'manual',
      external_id: null,
      external_account_id: null,
      external_course_id: null,
      external_url: null,
      last_synced_at: null,
      external_updated_at: null,
      sync_status: 'synced',
      external_submission_status: 'unknown',
    },
    { actor: 'user' }
  );

  // Snapshot sync cursor at end of Hour 1
  const hour1Overview = await service.getOverview(auth);
  let cursor = hour1Overview.sync_cursor;

  // Student adds personal notes to synced Classroom assignment AND edits Spanish workbook deadline (Scenario F)
  await repo.updateAssignment(
    'aadi',
    hour1Upsert.assignment.id,
    { personal_notes: 'Ask teacher about #17 in office hours' },
    { actor: 'user' }
  );
  await repo.updateAssignment(
    'aadi',
    manualHomework.id,
    { due_time_local: '18:20:00', due_date: '2026-12-03T02:20:00.000Z' },
    { actor: 'user' }
  );

  // --- Hour 2 (6:00 PM Pacific): Incremental changes + Evening assessment prep (Scenario C) + Escalation (Scenario D) ---
  currentNow = new Date('2026-12-02T18:00:00-08:00');
  const changesHour2 = await service.getChanges(auth, { cursor });
  assert.equal(changesHour2.changes.length >= 2, true);
  assert.ok(changesHour2.changes.some((c) => c.actor_type === 'user'));
  cursor = changesHour2.next_cursor;

  // Repeat Classroom sync -> unchanged, NO duplicate, personal notes preserved!
  const hour2Upsert = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'gcr_cw_1',
    external_course_id: 'gcr_precalc',
    title: 'Logarithms Problem Set',
    description: 'Odd problems 1-25',
    due_date: '2026-12-05',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    external_submission_status: 'not_submitted',
  });
  assert.equal(hour2Upsert.action, 'unchanged');
  assert.equal(
    hour2Upsert.assignment.personal_notes,
    'Ask teacher about #17 in office hours'
  );

  // Scenario C: Evening check at 6 PM discovers tomorrow's Biology Beta
  const eveningPrep = await service.listAssessments(auth, { tomorrow: true });
  assert.equal(eveningPrep.items.length, 1);
  assert.equal(eveningPrep.items[0].title, 'Biology Unit 4 Beta');
  assert.deepEqual(eveningPrep.items[0].topics, ['Mitosis', 'Meiosis']);

  // Scenario D: Escalation discovers manual personal homework due in 20 minutes (completed essay excluded)
  const urgent = await service.listAssignments(auth, {
    completed: false,
    due_within_minutes: 30,
  });
  assert.equal(urgent.items.length, 1);
  assert.equal(urgent.items[0].id, manualHomework.id);
  assert.equal(urgent.items[0].urgency_bucket, 'within_30m');

  // --- Hour 3: Classroom submission verified & personal manual homework untouched ---
  currentNow = new Date('2026-12-02T19:00:00-08:00');
  const hour3Upsert = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'gcr_cw_1',
    external_course_id: 'gcr_precalc',
    title: 'Logarithms Problem Set',
    due_date: '2026-12-05',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    completed: true,
    external_submission_status: 'turned_in',
  });
  assert.equal(hour3Upsert.action, 'updated');
  assert.equal(hour3Upsert.assignment.completed, true);
  assert.equal(
    hour3Upsert.assignment.personal_notes,
    'Ask teacher about #17 in office hours'
  );

  // Manual personal homework still exists untouched
  const stillExists = await service.getAssignment(auth, manualHomework.id);
  assert.equal(stillExists.source_provider, 'manual');

  // No incremental changes remain after cursor
  const changesAfter = await service.getChanges(auth, {
    cursor: (await service.getChanges(auth, { cursor })).next_cursor,
  });
  assert.equal(changesAfter.changes.length, 0);
});
