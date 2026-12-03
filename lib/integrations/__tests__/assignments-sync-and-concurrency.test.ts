import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';

async function setup() {
  const repo = new MemoryIntegrationRepository();
  const service = new IntegrationService(repo, {
    now: () => new Date('2026-12-02T18:00:00-08:00'),
  });
  repo.seedProfile({ id: 'student-1', email: 'student@example.com' });
  const pat = await service.createPersonalAccessToken('student-1', {
    name: 'Classroom Sync Agent',
    preset: 'assignment_sync',
    scopes: INTEGRATION_PRESETS.assignment_sync.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);
  const precalc = await service.createClass(auth, {
    name: 'AP Precalculus',
    source_provider: 'google_classroom',
    external_id: 'course_precalc_1',
  });
  const english = await service.createClass(auth, { name: 'English 11' });
  return { repo, service, auth, precalc, english };
}

test('external assignment upsert prevents duplicates, updates deadlines, preserves personal notes, and separates completion from LMS submission', async () => {
  const { repo, service, auth, precalc } = await setup();

  // 1. Initial discovery from Google Classroom
  const first = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'cw_101',
    external_course_id: 'course_precalc_1',
    title: 'Unit 2 Limits Practice',
    description: 'Complete problems 1-20.',
    due_date: '2026-12-10',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    external_url: 'https://classroom.google.com/c/1/a/101',
    external_submission_status: 'not_submitted',
  });
  assert.equal(first.action, 'created');
  assert.equal(first.assignment.class_id, precalc.id);
  assert.equal(first.assignment.completed, false);
  assert.equal(first.assignment.external_submission_status, 'not_submitted');

  // Student adds personal notes, subtasks, and pins the assignment in TaskTornado
  await repo.updateAssignment(
    'student-1',
    first.assignment.id,
    {
      personal_notes: 'Focus on #14 and #18 before quiz!',
      pinned: true,
      subtasks: [{ id: 'st-1', title: 'Review notes', completed: true }],
    },
    { actor: 'user' }
  );

  // 2. Repeated upsert an hour later creates NO duplicate
  const repeat = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'cw_101',
    external_course_id: 'course_precalc_1',
    title: 'Unit 2 Limits Practice',
    description: 'Complete problems 1-20.',
    due_date: '2026-12-10',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    external_url: 'https://classroom.google.com/c/1/a/101',
    external_submission_status: 'not_submitted',
  });
  assert.equal(repeat.action, 'unchanged');
  assert.equal(repeat.assignment.id, first.assignment.id);

  // 3. Teacher updates deadline; personal notes, subtasks, and pinned status remain intact
  const deadlineUpdate = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'cw_101',
    external_course_id: 'course_precalc_1',
    title: 'Unit 2 Limits Practice',
    description: 'Complete problems 1-22 (added 2 bonus problems).',
    due_date: '2026-12-12',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
  });
  assert.equal(deadlineUpdate.action, 'updated');
  assert.equal(deadlineUpdate.assignment.due_date, '2026-12-12');
  assert.equal(
    deadlineUpdate.assignment.personal_notes,
    'Focus on #14 and #18 before quiz!'
  );
  assert.equal(deadlineUpdate.assignment.pinned, true);
  assert.equal(deadlineUpdate.assignment.subtasks.length, 1);
  assert.ok(deadlineUpdate.preserved_personal_fields.includes('personal_notes'));

  // 4. Marking complete locally does NOT claim external Classroom submission
  const localComplete = await service.completeAssignment(auth, first.assignment.id);
  assert.equal(localComplete.completed, true);
  assert.equal(localComplete.external_submission_status, 'not_submitted');

  // 5. Reopening and then verifying Classroom submission updates both cleanly
  const reopened = await service.reopenAssignment(auth, first.assignment.id);
  assert.equal(reopened.completed, false);

  const submittedInClassroom = await service.upsertExternalAssignment(auth, {
    source_provider: 'google_classroom',
    external_id: 'cw_101',
    external_course_id: 'course_precalc_1',
    title: 'Unit 2 Limits Practice',
    due_date: '2026-12-12',
    due_time: '23:59',
    due_timezone: 'America/Los_Angeles',
    completed: true,
    external_submission_status: 'turned_in',
  });
  assert.equal(submittedInClassroom.assignment.completed, true);
  assert.equal(
    submittedInClassroom.assignment.external_submission_status,
    'turned_in'
  );

  // Confirm only 1 assignment exists in DB
  const list = await service.listAssignments(auth);
  assert.equal(list.items.length, 1);
});

test('idempotency keys replay identical mutations and reject mismatched payloads with 409', async () => {
  const { service, auth, english } = await setup();
  const body = {
    class_id: english.id,
    title: 'Rhetorical Analysis Draft',
    due_date: '2026-12-09',
  };

  const first = await service.executeIdempotent(
    auth,
    'POST',
    '/api/v1/assignments',
    'idem-key-1',
    body,
    201,
    async () => ({
      status: 201,
      body: await service.createAssignment(auth, body),
    })
  );
  assert.equal(first.replayed, false);
  assert.equal(first.status, 201);

  const replay = await service.executeIdempotent(
    auth,
    'POST',
    '/api/v1/assignments',
    'idem-key-1',
    body,
    201,
    async () => {
      throw new Error('Should not re-execute on idempotent replay');
    }
  );
  assert.equal(replay.replayed, true);
  assert.equal((replay.body as { id: string }).id, first.body.id);

  await assert.rejects(
    () =>
      service.executeIdempotent(
        auth,
        'POST',
        '/api/v1/assignments',
        'idem-key-1',
        { ...body, title: 'Different Title' },
        201,
        async () => ({ status: 201, body: null })
      ),
    (err: any) => err.status === 409 && err.code === 'idempotency_key_mismatch'
  );
});

test('optimistic concurrency detects stale versions and activity undo safely reverts creations', async () => {
  const { service, auth, english } = await setup();
  const created = await service.createAssignment(auth, {
    class_id: english.id,
    title: 'Spanish Workbook Page 42',
    due_date: '2026-12-03',
  });
  assert.equal(created.version, 1);

  const updated = await service.updateAssignment(
    auth,
    created.id,
    { title: 'Spanish Workbook Page 42-43' },
    1
  );
  assert.equal(updated.version, 2);

  // Stale version fails with 409 version_conflict
  await assert.rejects(
    () =>
      service.updateAssignment(
        auth,
        created.id,
        { title: 'Stale Overwrite' },
        1
      ),
    (err: any) => err.status === 409 && err.code === 'version_conflict'
  );

  // Undo the initial creation via activity log
  const activity = await service.listActivity('student-1');
  const creationEntry = activity.find(
    (a) => a.operation === 'assignment.created' && a.resource_id === created.id
  )!;
  assert.equal(creationEntry.reversible, true);
  await service.undoActivityEntry('student-1', creationEntry.id);

  await assert.rejects(
    () => service.getAssignment(auth, created.id),
    (err: any) => err.status === 404
  );
});
