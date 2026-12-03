import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error Node's type-stripping runner needs the source extension.
import { MemoryIntegrationRepository } from '../memory-repository.ts';
// @ts-expect-error Node's type-stripping runner needs the source extension.
import { IntegrationService, INTEGRATION_PRESETS } from '../service.ts';

function setup(nowIso = '2026-12-02T18:00:00-08:00') {
  const repo = new MemoryIntegrationRepository();
  const service = new IntegrationService(repo, {
    now: () => new Date(nowIso),
  });
  repo.seedProfile({ id: 'student-1', email: 'student@example.com' });
  repo.seedProfile({ id: 'classmate-2', email: 'classmate@example.com' });
  return { repo, service };
}

test('first-class assessments support BETA/ALPHA types, topics, study materials, prep status, and tomorrow evening prep queries', async () => {
  const { service } = setup('2026-12-02T18:00:00-08:00');
  const pat = await service.createPersonalAccessToken('student-1', {
    name: 'Assistant',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);
  const bio = await service.createClass(auth, { name: 'AP Biology' });

  // At 6 PM Pacific on Dec 2, UTC is already Dec 3!
  // Local tomorrow in America/Los_Angeles MUST still be 2026-12-03.
  const tomorrowBeta = await service.createAssessment(auth, {
    class_id: bio.id,
    title: 'Cell Respiration Unit 3 BETA',
    assessment_type: 'BETA',
    scheduled_date: '2026-12-03',
    scheduled_time: '09:30',
    scheduled_timezone: 'America/Los_Angeles',
    topics: ['Glycolysis', 'Krebs Cycle', 'Oxidative Phosphorylation'],
    study_materials: ['https://example.com/bio-review'],
    review_guide_links: [{ url: 'https://example.com/unit3-guide', title: 'Unit 3 Guide' }],
    preparation_status: 'reviewing',
    importance: 'high',
    date_confidence: 'confirmed',
    personal_notes: 'Review ATP yield chart tonight',
  });

  await service.createAssessment(auth, {
    class_id: bio.id,
    title: 'Next Week ALPHA',
    assessment_type: 'ALPHA',
    scheduled_date: '2026-12-10',
    date_confidence: 'tentative',
  });

  // Scenario C: 6 PM check for tomorrow's assessments
  const tomorrowOnly = await service.listAssessments(auth, { tomorrow: true });
  assert.equal(tomorrowOnly.items.length, 1);
  assert.equal(tomorrowOnly.items[0].id, tomorrowBeta.id);
  assert.deepEqual(tomorrowOnly.items[0].topics, [
    'Glycolysis',
    'Krebs Cycle',
    'Oxidative Phosphorylation',
  ]);
  assert.equal(tomorrowOnly.items[0].review_guide_links[0].title, 'Unit 3 Guide');
  assert.equal(tomorrowOnly.items[0].kind, 'assessment');
  assert.equal(tomorrowOnly.items[0].score, undefined);
});

test('personal grades require grades:read/grades:write, isolate shared class grades, and clarify official gradebooks are untouched', async () => {
  const { repo, service } = setup();
  const patNoGrades = await service.createPersonalAccessToken('student-1', {
    name: 'No Grades',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const patWithGrades = await service.createPersonalAccessToken('student-1', {
    name: 'With Grades',
    preset: 'custom',
    scopes: [
      ...INTEGRATION_PRESETS.academic_assistant.scopes,
      'grades:read',
      'grades:write',
    ],
  });

  const authNoGrades = await service.authenticateBearerToken(patNoGrades.access_token);
  const authGrades = await service.authenticateBearerToken(patWithGrades.access_token);

  const personalClass = await service.createClass(authGrades, { name: 'Calculus' });
  const sharedClass = await repo.createClass('classmate-2', { name: 'Shared Physics' });
  repo.seedSharedClassMember(sharedClass.id, 'student-1');

  await service.updateClassGrade(authGrades, personalClass.id, {
    grade: 94.5,
    target_grade: 'A',
  });

  // Cannot update or read classmate's shared class grade
  await assert.rejects(
    () => service.updateClassGrade(authGrades, sharedClass.id, { grade: 100 }),
    (e: any) => e.status === 404
  );

  // Without grades:read, grade fields are stripped from class responses
  const clsWithoutGrades = await service.getClass(authNoGrades, personalClass.id);
  assert.equal(clsWithoutGrades.grade, undefined);

  const summary = await service.getGradesSummary(authGrades);
  assert.match(summary.disclaimer, /do not modify official school gradebooks/i);
  assert.equal(summary.classes.length, 1);
  assert.equal(summary.classes[0].grade_percentage, 94.5);
});

test('unified calendar and reminders support escalation buckets (72h down to 1m) and evening-before assessment prep', async () => {
  const { service } = setup('2026-12-02T18:00:00-08:00');
  const pat = await service.createPersonalAccessToken('student-1', {
    name: 'Reminder Dot',
    preset: 'academic_assistant',
    scopes: INTEGRATION_PRESETS.academic_assistant.scopes,
  });
  const auth = await service.authenticateBearerToken(pat.access_token);
  const hist = await service.createClass(auth, { name: 'US History' });

  // Assignment due in 25 minutes from 18:00 -> 18:25 local
  await service.createAssignment(auth, {
    class_id: hist.id,
    title: 'Reading Check',
    due_date: '2026-12-02',
    due_time: '18:25',
    due_timezone: 'America/Los_Angeles',
  });

  // Assignment due in 5 minutes from 18:00 -> 18:05 local
  await service.createAssignment(auth, {
    class_id: hist.id,
    title: 'Exit Ticket',
    due_date: '2026-12-02',
    due_time: '18:05',
    due_timezone: 'America/Los_Angeles',
  });

  // Completed assignment should NOT appear in incomplete escalation candidates
  await service.createAssignment(auth, {
    class_id: hist.id,
    title: 'Already Finished',
    due_date: '2026-12-02',
    due_time: '18:10',
    due_timezone: 'America/Los_Angeles',
    completed: true,
  });

  await service.createAssessment(auth, {
    class_id: hist.id,
    title: 'History Quiz',
    assessment_type: 'quiz',
    scheduled_date: '2026-12-03',
  });

  await service.createCalendarEvent(auth, {
    title: 'History Study Block',
    event_type: 'study_session',
    start_date: '2026-12-02',
    start_time: '19:00',
    end_time: '20:00',
    timezone: 'America/Los_Angeles',
  });

  const reminders = await service.listReminders(auth);
  assert.equal(reminders.delivery_mode, 'external_agent');
  assert.equal(reminders.assignment_deadline_candidates.length, 2);
  assert.equal(reminders.assignment_deadline_candidates[0].urgency_bucket, 'within_5m');
  assert.equal(reminders.assignment_deadline_candidates[1].urgency_bucket, 'within_30m');
  assert.equal(reminders.evening_before_assessment_candidates.length, 1);
  assert.equal(reminders.evening_before_assessment_candidates[0].title, 'History Quiz');

  const cal = await service.getUnifiedCalendar(auth, {
    start_date: '2026-12-01',
    end_date: '2026-12-10',
  });
  assert.equal(cal.events.length, 1);
  assert.equal(cal.assessments.length, 1);
  assert.equal(cal.assignments.length, 3);
});
