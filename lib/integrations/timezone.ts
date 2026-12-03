export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_ONLY_REGEX = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export type LocalDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateString: string;
  timeString: string;
};

export type NormalizedDeadline = {
  due_date_only: boolean;
  due_date_local: string;
  due_time_local: string | null;
  due_timezone: string;
  due_date_iso: string;
  due_at: string | null;
  due_at_local: string;
  effective_due_at: string;
};

export type UrgencyBucket =
  | 'overdue'
  | 'within_1m'
  | 'within_5m'
  | 'within_10m'
  | 'within_30m'
  | 'within_1h'
  | 'within_3h'
  | 'within_12h'
  | 'within_24h'
  | 'within_72h'
  | 'within_7d'
  | 'later';

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string' || timeZone.length > 100) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(
  timeZone: string | null | undefined,
  fallback = DEFAULT_TIMEZONE
): string {
  if (timeZone && isValidTimeZone(timeZone)) return timeZone;
  return isValidTimeZone(fallback) ? fallback : 'UTC';
}

export function parseCalendarDateString(dateStr: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const match = DATE_ONLY_REGEX.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function parseTimeString(timeStr: string): {
  hour: number;
  minute: number;
  second: number;
  normalized: string;
} | null {
  const match = TIME_ONLY_REGEX.exec(timeStr.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  if (hour > 23 || minute > 59 || second > 59) return null;
  return {
    hour,
    minute,
    second,
    normalized: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getLocalDateParts(date: Date, timeZone: string): LocalDateParts {
  const zone = normalizeTimeZone(timeZone);
  const parts = getPartsFormatter(zone).formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }
  const year = Number(lookup.year);
  const month = Number(lookup.month);
  const day = Number(lookup.day);
  const hour = Number(lookup.hour) % 24;
  const minute = Number(lookup.minute);
  const second = Number(lookup.second);

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateString: `${year}-${pad2(month)}-${pad2(day)}`,
    timeString: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
  };
}

export function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const local = getLocalDateParts(date, timeZone);
  const asUtcMs = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second
  );
  const actualSecMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtcMs - actualSecMs) / 60_000);
}

export function formatOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `${sign}${pad2(hours)}:${pad2(mins)}`;
}

/**
 * Converts a wall-clock date + time in an IANA timezone to the exact UTC Date
 * and ISO-8601 zoned string. Handles DST spring-forward gaps and fall-back
 * repeated hours deterministically using compatible resolution (first/standard
 * progression without drifting across calendar days).
 */
export function localDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string
): {
  utcDate: Date;
  utcIso: string;
  localIso: string;
  offset: string;
} {
  const parsedDate = parseCalendarDateString(dateStr);
  const parsedTime = parseTimeString(timeStr);
  if (!parsedDate || !parsedTime) {
    throw new Error(`Invalid local date/time: ${dateStr} ${timeStr}`);
  }
  const zone = normalizeTimeZone(timeZone);
  const targetWallMs = Date.UTC(
    parsedDate.year,
    parsedDate.month - 1,
    parsedDate.day,
    parsedTime.hour,
    parsedTime.minute,
    parsedTime.second
  );

  let guessMs = targetWallMs;
  for (let i = 0; i < 4; i += 1) {
    const offsetMin = getTimeZoneOffsetMinutes(new Date(guessMs), zone);
    const nextGuess = targetWallMs - offsetMin * 60_000;
    if (nextGuess === guessMs) break;
    guessMs = nextGuess;
  }

  // Handle DST spring-forward nonexistent wall times (e.g., 02:30 on spring-forward Sunday).
  const resolvedLocal = getLocalDateParts(new Date(guessMs), zone);
  const resolvedWallMs = Date.UTC(
    resolvedLocal.year,
    resolvedLocal.month - 1,
    resolvedLocal.day,
    resolvedLocal.hour,
    resolvedLocal.minute,
    resolvedLocal.second
  );
  if (resolvedWallMs !== targetWallMs) {
    // Advance past the spring-forward gap using the offset before the jump.
    const earlierOffsetMin = getTimeZoneOffsetMinutes(
      new Date(targetWallMs - 12 * 3600_000),
      zone
    );
    guessMs = targetWallMs - earlierOffsetMin * 60_000;
  }

  const utcDate = new Date(guessMs);
  const actualLocal = getLocalDateParts(utcDate, zone);
  const finalOffsetMin = getTimeZoneOffsetMinutes(utcDate, zone);
  const offset = formatOffset(finalOffsetMin);

  return {
    utcDate,
    utcIso: utcDate.toISOString(),
    localIso: `${actualLocal.dateString}T${actualLocal.timeString}${offset}`,
    offset,
  };
}

export function addLocalDays(dateStr: string, days: number): string {
  const parsed = parseCalendarDateString(dateStr);
  if (!parsed) throw new Error(`Invalid calendar date: ${dateStr}`);
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days, 12, 0, 0));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function todayInTimeZone(timeZone: string, now = new Date()): string {
  return getLocalDateParts(now, normalizeTimeZone(timeZone)).dateString;
}

/**
 * Normalizes deadline input from REST/MCP clients into canonical TaskTornado
 * storage and API fields without timezone drift.
 */
export function normalizeDeadlineInput(
  input: {
    due_date?: string | null;
    due_time?: string | null;
    due_at?: string | null;
    due_timezone?: string | null;
    due_date_only?: boolean | null;
  },
  userTimeZone: string
): NormalizedDeadline {
  const zone = normalizeTimeZone(input.due_timezone || userTimeZone);

  if (input.due_at) {
    const parsedInstant = new Date(input.due_at);
    if (Number.isNaN(parsedInstant.getTime())) {
      throw new Error('Invalid due_at timestamp.');
    }
    const local = getLocalDateParts(parsedInstant, zone);
    const offset = formatOffset(getTimeZoneOffsetMinutes(parsedInstant, zone));
    const isDateOnly = input.due_date_only === true;
    if (isDateOnly) {
      const endOfDay = localDateTimeToUtc(local.dateString, '23:59:59', zone);
      return {
        due_date_only: true,
        due_date_local: local.dateString,
        due_time_local: null,
        due_timezone: zone,
        // Noon UTC keeps legacy UI calendar-day extractors in the exact calendar day across all timezones.
        due_date_iso: `${local.dateString}T12:00:00.000Z`,
        due_at: null,
        due_at_local: local.dateString,
        effective_due_at: endOfDay.utcIso,
      };
    }
    return {
      due_date_only: false,
      due_date_local: local.dateString,
      due_time_local: local.timeString,
      due_timezone: zone,
      due_date_iso: parsedInstant.toISOString(),
      due_at: parsedInstant.toISOString(),
      due_at_local: `${local.dateString}T${local.timeString}${offset}`,
      effective_due_at: parsedInstant.toISOString(),
    };
  }

  const rawDate = input.due_date?.trim() || '';
  if (!rawDate) {
    throw new Error('A due_date or due_at is required.');
  }

  // Support YYYY-MM-DD with optional explicit due_time
  if (DATE_ONLY_REGEX.test(rawDate)) {
    const parsedTime = input.due_time ? parseTimeString(input.due_time) : null;
    if (input.due_time && !parsedTime) {
      throw new Error('Invalid due_time. Use HH:MM or HH:MM:SS.');
    }
    const isDateOnly = input.due_date_only ?? !parsedTime;
    if (isDateOnly || !parsedTime) {
      const endOfDay = localDateTimeToUtc(rawDate, '23:59:59', zone);
      return {
        due_date_only: true,
        due_date_local: rawDate,
        due_time_local: null,
        due_timezone: zone,
        due_date_iso: `${rawDate}T12:00:00.000Z`,
        due_at: null,
        due_at_local: rawDate,
        effective_due_at: endOfDay.utcIso,
      };
    }

    const zoned = localDateTimeToUtc(rawDate, parsedTime.normalized, zone);
    return {
      due_date_only: false,
      due_date_local: rawDate,
      due_time_local: parsedTime.normalized,
      due_timezone: zone,
      due_date_iso: zoned.utcIso,
      due_at: zoned.utcIso,
      due_at_local: zoned.localIso,
      effective_due_at: zoned.utcIso,
    };
  }

  // ISO datetime passed in due_date
  const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawDate);
  if (hasExplicitOffset) {
    const parsedInstant = new Date(rawDate);
    if (Number.isNaN(parsedInstant.getTime())) {
      throw new Error('Invalid due_date ISO timestamp.');
    }
    const local = getLocalDateParts(parsedInstant, zone);
    const offset = formatOffset(getTimeZoneOffsetMinutes(parsedInstant, zone));
    return {
      due_date_only: false,
      due_date_local: local.dateString,
      due_time_local: local.timeString,
      due_timezone: zone,
      due_date_iso: parsedInstant.toISOString(),
      due_at: parsedInstant.toISOString(),
      due_at_local: `${local.dateString}T${local.timeString}${offset}`,
      effective_due_at: parsedInstant.toISOString(),
    };
  }

  const naiveMatch = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)/.exec(rawDate);
  if (naiveMatch) {
    const parsedTime = parseTimeString(naiveMatch[2]);
    if (!parsedTime) throw new Error('Invalid due_date time component.');
    const zoned = localDateTimeToUtc(naiveMatch[1], parsedTime.normalized, zone);
    return {
      due_date_only: false,
      due_date_local: naiveMatch[1],
      due_time_local: parsedTime.normalized,
      due_timezone: zone,
      due_date_iso: zoned.utcIso,
      due_at: zoned.utcIso,
      due_at_local: zoned.localIso,
      effective_due_at: zoned.utcIso,
    };
  }

  throw new Error('Invalid due_date format. Expected YYYY-MM-DD or ISO-8601.');
}

export function formatAssignmentDeadlines(
  row: {
    due_date: string;
    due_date_only?: boolean | null;
    due_date_local?: string | null;
    due_time_local?: string | null;
    due_timezone?: string | null;
  },
  fallbackTimeZone: string
): NormalizedDeadline {
  const zone = normalizeTimeZone(row.due_timezone || fallbackTimeZone);
  const isDateOnly =
    row.due_date_only !== undefined && row.due_date_only !== null
      ? Boolean(row.due_date_only)
      : !row.due_time_local;

  if (isDateOnly) {
    const localDate =
      row.due_date_local ||
      (DATE_ONLY_REGEX.test(row.due_date.slice(0, 10))
        ? row.due_date.slice(0, 10)
        : getLocalDateParts(new Date(row.due_date), zone).dateString);
    const endOfDay = localDateTimeToUtc(localDate, '23:59:59', zone);
    return {
      due_date_only: true,
      due_date_local: localDate,
      due_time_local: null,
      due_timezone: zone,
      due_date_iso: row.due_date,
      due_at: null,
      due_at_local: localDate,
      effective_due_at: endOfDay.utcIso,
    };
  }

  if (row.due_date_local && row.due_time_local) {
    const zoned = localDateTimeToUtc(
      row.due_date_local,
      row.due_time_local.slice(0, 8),
      zone
    );
    return {
      due_date_only: false,
      due_date_local: row.due_date_local,
      due_time_local: row.due_time_local.slice(0, 8),
      due_timezone: zone,
      due_date_iso: zoned.utcIso,
      due_at: zoned.utcIso,
      due_at_local: zoned.localIso,
      effective_due_at: zoned.utcIso,
    };
  }

  const instant = new Date(row.due_date);
  const local = getLocalDateParts(instant, zone);
  const offset = formatOffset(getTimeZoneOffsetMinutes(instant, zone));
  return {
    due_date_only: false,
    due_date_local: local.dateString,
    due_time_local: local.timeString,
    due_timezone: zone,
    due_date_iso: instant.toISOString(),
    due_at: instant.toISOString(),
    due_at_local: `${local.dateString}T${local.timeString}${offset}`,
    effective_due_at: instant.toISOString(),
  };
}

export function formatAssessmentSchedule(
  row: {
    test_date: string;
    test_time?: string | null;
    all_day?: boolean | null;
    scheduled_timezone?: string | null;
  },
  fallbackTimeZone: string
): {
  all_day: boolean;
  scheduled_date: string;
  scheduled_time: string | null;
  scheduled_timezone: string;
  scheduled_at: string | null;
  scheduled_at_local: string;
} {
  const zone = normalizeTimeZone(row.scheduled_timezone || fallbackTimeZone);
  const cleanTime =
    typeof row.test_time === 'string' && row.test_time.trim()
      ? row.test_time.replace(/Z$/, '').slice(0, 8)
      : null;
  const allDay = row.all_day ?? !cleanTime;

  if (allDay || !cleanTime) {
    return {
      all_day: true,
      scheduled_date: row.test_date,
      scheduled_time: null,
      scheduled_timezone: zone,
      scheduled_at: null,
      scheduled_at_local: row.test_date,
    };
  }

  const zoned = localDateTimeToUtc(row.test_date, cleanTime, zone);
  return {
    all_day: false,
    scheduled_date: row.test_date,
    scheduled_time: cleanTime,
    scheduled_timezone: zone,
    scheduled_at: zoned.utcIso,
    scheduled_at_local: zoned.localIso,
  };
}

export function getMinutesUntilDeadline(
  effectiveDueAtIso: string,
  now = new Date()
): number {
  const targetMs = new Date(effectiveDueAtIso).getTime();
  return Math.floor((targetMs - now.getTime()) / 60_000);
}

export function classifyUrgencyBucket(minutesRemaining: number): UrgencyBucket {
  if (minutesRemaining < 0) return 'overdue';
  if (minutesRemaining <= 1) return 'within_1m';
  if (minutesRemaining <= 5) return 'within_5m';
  if (minutesRemaining <= 10) return 'within_10m';
  if (minutesRemaining <= 30) return 'within_30m';
  if (minutesRemaining <= 60) return 'within_1h';
  if (minutesRemaining <= 180) return 'within_3h';
  if (minutesRemaining <= 720) return 'within_12h';
  if (minutesRemaining <= 1440) return 'within_24h';
  if (minutesRemaining <= 4320) return 'within_72h';
  if (minutesRemaining <= 10080) return 'within_7d';
  return 'later';
}
