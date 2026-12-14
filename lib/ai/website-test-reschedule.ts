import { z } from 'zod';
import type { readChatEvents } from '@/lib/ai/chat-stream';
import type { GroqTool } from '@/lib/ai/groq';
import type { Class, ClassContextType } from '@/context/ClassContext';
import type { Test, TestContextType } from '@/context/TestContext';

export const TEST_RESCHEDULE_PENDING = 'Review the proposed test date.';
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
    description: 'Propose a calendar date change for one existing upcoming personal test for website review.',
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
    before.version !== after.version || start.cls?.id !== latest.cls?.id ||
    start.cls?.name !== latest.cls?.name || start.cls?.version !== latest.cls?.version ||
    start.cls?.updated_at !== latest.cls?.updated_at;
}

// Keep an in-flight or successful write against the same context revision from
// being repeated while the context still exposes the previous date.
type Write = { revision: string; pending: boolean };
const recentWrites = new Map<string, Write>();

const unavailable = 'Your test schedule is unavailable or changed. Please check your tests and try again.';
const failure = (text: string) => ({ status: 'error' as const, text });
type Outcome = ReturnType<typeof failure> | { status: 'success'; text: string };

function eligibilityError(test: ScheduledTest, cls: Class, userId: string, newDate: string, today: string) {
  if (!isPersonal(test, cls, userId) || test.status !== 'upcoming' || test.completed_at ||
      !isCalendarDate(test.testDate) || test.testDate < today || test.id.startsWith('temp-')) {
    return 'I can only reschedule an existing upcoming personal test.';
  }
  if (newDate < today) return 'Please choose today or a future date for the test.';
  if (test.testDate === newDate) return `That test is already scheduled for ${newDate}. No change was made.`;
}

export function proposeTestReschedule(
  events: ReadonlyArray<{ id: unknown; args: unknown }>,
  atSend: Schedule,
  latest: Schedule,
  today: string,
  isCurrent: boolean,
) {
  const [event] = events;
  const args = events.length === 1 && typeof event.id === 'string' && event.id.trim()
    ? parseTestReschedule(event.args)
    : null;
  if (!args) return failure(TEST_RESCHEDULE_CLARIFY);
  const userId = latest.userId;
  if (!isCurrent || !isAvailable(atSend) || !isAvailable(latest) ||
      !userId || atSend.userId !== userId) return failure(unavailable);

  const original = matchTests(atSend, args);
  const current = matchTests(latest, args);
  if (original.length > 1 || current.length > 1) {
    return failure('More than one test matches. Please restate the request with the exact title, class and current date.');
  }
  if (!original.length && !current.length) {
    return failure('I couldn’t find that test. Please restate the request with its exact title, class or current date.');
  }
  const [initial] = original;
  const [target] = current;
  if (!initial?.cls || !target?.cls || changed(initial, target)) return failure(unavailable);

  const { newDate } = args;
  const ineligible = eligibilityError(target.test, target.cls, userId, newDate, today);
  if (ineligible) return failure(ineligible);
  if (!isPersonal(initial.test, initial.cls, userId)) return failure(unavailable);
  const snapshot = { test: { ...target.test }, cls: { ...target.cls } };
  let awaitingReview = true;

  return {
    status: 'review' as const,
    title: snapshot.test.title,
    className: snapshot.cls.name,
    currentDate: snapshot.test.testDate,
    newDate,
    cancel() {
      awaitingReview = false;
    },
    async confirm(schedule: Schedule, confirmToday: string): Promise<Outcome | undefined> {
      if (!awaitingReview) return;
      awaitingReview = false;
      if (schedule.userId !== userId || !isAvailable(schedule)) return failure(unavailable);
      const matches = matchTests(schedule, args);
      const [match] = matches;
      if (matches.length !== 1 || !match?.cls || changed(snapshot, match)) return failure(unavailable);
      const error = eligibilityError(match.test, match.cls, userId, newDate, confirmToday);
      if (error) return failure(error);

      const test = match.test;
      const key = JSON.stringify([userId, test.id]);
      const revision = JSON.stringify([test.testDate, test.updated_at, test.version]);
      const lastWrite = recentWrites.get(key);
      if (lastWrite?.pending || lastWrite?.revision === revision) return failure(unavailable);
      const write = { revision, pending: true };
      recentWrites.set(key, write);
      try {
        await schedule.tests.updateTest(snapshot.test.id, { testDate: newDate });
        write.pending = false;
        return { status: 'success', text: `Your test was rescheduled to ${newDate}.` };
      } catch {
        recentWrites.delete(key);
        return failure('I couldn’t confirm the test was rescheduled. Please check your test schedule before trying again.');
      }
    },
  };
}

type ChatEvent = ReturnType<typeof readChatEvents> extends AsyncIterable<infer Event> ? Event : never;

// A terminal marker can precede usage metadata. Wait for EOF before allowing
// any tool to run, and reject tools sent after that marker.
export async function* deferWebsiteChatCompletion(
  events: AsyncIterable<ChatEvent>,
): AsyncGenerator<ChatEvent> {
  let complete = false;
  for await (const event of events) {
    if ((complete || event.done) && event.toolCall) throw new Error('Aurora sent a tool after the reply ended. Please try again.');
    if (event.done) {
      complete = true;
      yield { ...event, done: false };
      continue;
    }
    yield event;
  }
  if (complete) yield { done: true };
}

export type TestRescheduleReview = Extract<ReturnType<typeof proposeTestReschedule>, { status: 'review' }>;
