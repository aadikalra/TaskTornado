import { z } from 'zod';
import type { GroqTool } from '@/lib/ai/groq';
import type { Class, ClassContextType } from '@/context/ClassContext';
import type { Test, TestContextType } from '@/context/TestContext';

export const TEST_RESCHEDULE_PENDING = 'Rescheduling your test…';
export const TEST_RESCHEDULE_CLARIFY = 'To reschedule a test, please include its exact title and new date, plus the class or current date if needed to identify it. Aurora can change the date only.';

function isCalendarDate(value: string) {
  const parts = /^([1-9]\d{3})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts || value.length !== 10) return false;
  const [, year, month, day] = parts;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() + 1 === Number(month) && date.getUTCDate() === Number(day);
}

const calendarDate = z.string().refine(isCalendarDate);
const selector = z.string().max(200).refine(value => value.trim().length > 0);
const rescheduleSchema = z.object({
  title: selector,
  className: selector.optional(),
  currentDate: calendarDate.optional(),
  newDate: calendarDate,
}).strict();

export const testRescheduleTool: GroqTool = {
  type: 'function',
  function: {
    name: 'update_test',
    description: 'Reschedule the calendar date of one existing upcoming personal test.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string', description: 'Exact existing test title' },
        className: { type: 'string', description: 'Exact existing class name, if known' },
        currentDate: { type: 'string', description: 'Current scheduled date, if known, as YYYY-MM-DD' },
        newDate: { type: 'string', description: 'Requested new calendar date as YYYY-MM-DD' },
      },
      required: ['title', 'newDate'],
    },
  },
};

export function parseTestReschedule(args: unknown) {
  const parsed = rescheduleSchema.safeParse(args);
  return parsed.success ? parsed.data : null;
}

type Schedule = {
  userId: string | undefined;
  classes: ClassContextType;
  tests: TestContextType;
};

function normalize(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

// Loaded rows retain this timestamp, though the context type also permits
// optimistic rows without it.
type ScheduledTest = Test & { updated_at?: string | null };

function matchTests(schedule: Schedule, args: z.infer<typeof rescheduleSchema>) {
  const classes = new Map(schedule.classes.classes.map(cls => [cls.id, cls]));
  const className = args.className === undefined ? undefined : normalize(args.className);
  return schedule.tests.tests.flatMap((test: ScheduledTest) => {
    if (normalize(test.title) !== normalize(args.title) ||
        (args.currentDate !== undefined && test.testDate !== args.currentDate)) return [];
    const cls = classes.get(test.classId);
    // A matching test with a missing class is still a possible match.
    if (cls && className !== undefined && normalize(cls.name) !== className) return [];
    return [{ test, cls }];
  });
}

function isPersonal(test: Test, cls: Class, userId: string) {
  return test.user_id === userId && cls.user_id === userId && !cls.is_shared &&
    !cls.shared_owner_id && (!test.source_provider || test.source_provider === 'manual') &&
    !test.external_id && !test.external_account_id && !test.external_course_id;
}

function isAvailable(schedule: Schedule) {
  return schedule.userId && !schedule.tests.loading && !schedule.tests.error &&
    !schedule.classes.loading && !schedule.classes.error;
}

function changed(
  start: { test: ScheduledTest; cls?: Class },
  latest: { test: ScheduledTest; cls?: Class },
) {
  const before = start.test;
  const after = latest.test;
  return before.id !== after.id || before.classId !== after.classId || before.title !== after.title ||
    before.testDate !== after.testDate || before.testTime !== after.testTime ||
    before.status !== after.status || before.updated_at !== after.updated_at ||
    before.version !== after.version || start.cls?.name !== latest.cls?.name;
}

// Keep an in-flight or successful write against the same context revision from
// being repeated while the context still exposes the previous date.
type Write = { revision: string; pending: boolean };
const recentWrites = new Map<string, Write>();

export async function executeTestReschedule(
  rawArgs: unknown,
  atSend: Schedule,
  latest: Schedule,
  today: string,
  isCurrent: boolean,
): Promise<{ status: 'success' | 'error'; text: string }> {
  const failure = (text: string) => ({ status: 'error' as const, text });
  const unavailable = 'Your test schedule is unavailable or changed while Aurora was replying. Please check your tests and try again.';
  const args = parseTestReschedule(rawArgs);
  if (!args) return failure(TEST_RESCHEDULE_CLARIFY);
  if (!isCurrent || !isAvailable(atSend) || !isAvailable(latest) ||
      !latest.userId || atSend.userId !== latest.userId) return failure(unavailable);

  const original = matchTests(atSend, args);
  const current = matchTests(latest, args);
  if (original.length > 1 || current.length > 1) {
    return failure('More than one test matches. Please restate the request with the exact title, class and current date.');
  }
  if (!original.length && !current.length) {
    return failure('I couldn’t find that test. Please restate the request with its exact title, class or current date.');
  }
  if (!original.length || !current.length || changed(original[0], current[0])) return failure(unavailable);

  const { test, cls } = current[0];
  const initial = original[0];
  if (!cls || !initial.cls) return failure(unavailable);
  if (!isPersonal(test, cls, latest.userId) || !isPersonal(initial.test, initial.cls, latest.userId) ||
      test.status !== 'upcoming' || test.completed_at || !isCalendarDate(test.testDate) ||
      test.testDate < today || test.id.startsWith('temp-')) {
    return failure('I can only reschedule an existing upcoming personal test.');
  }
  if (args.newDate < today) return failure('Please choose today or a future date for the test.');
  if (test.testDate === args.newDate) {
    return failure(`That test is already scheduled for ${args.newDate}. No change was made.`);
  }

  const key = JSON.stringify([latest.userId, test.id]);
  const revision = JSON.stringify([test.testDate, test.updated_at, test.version]);
  const lastWrite = recentWrites.get(key);
  if (lastWrite?.pending || lastWrite?.revision === revision) return failure(unavailable);

  const write = { revision, pending: true };
  recentWrites.set(key, write);
  try {
    await latest.tests.updateTest(test.id, { testDate: args.newDate });
    write.pending = false;
    return { status: 'success', text: `Your test was rescheduled to ${args.newDate}.` };
  } catch {
    recentWrites.delete(key);
    return failure('I couldn’t confirm the test was rescheduled. Please check your test schedule before trying again.');
  }
}
