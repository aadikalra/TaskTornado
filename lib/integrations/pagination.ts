// @ts-expect-error Node's type-stripping test runner requires the source extension.
import { IntegrationError } from './errors.ts';

export type CursorPayload = {
  sortKey: string;
  id: string;
};

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(rawCursor: string | null | undefined): CursorPayload | null {
  if (!rawCursor) return null;
  if (rawCursor.length > 512) {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Pagination cursor is invalid.',
    });
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(rawCursor, 'base64url').toString('utf8')
    ) as unknown;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      typeof (parsed as CursorPayload).sortKey !== 'string' ||
      typeof (parsed as CursorPayload).id !== 'string'
    ) {
      throw new Error('Malformed cursor payload');
    }
    return {
      sortKey: (parsed as CursorPayload).sortKey,
      id: (parsed as CursorPayload).id,
    };
  } catch {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Pagination cursor is invalid.',
    });
  }
}

export function parseLimit(
  rawLimit: string | number | null | undefined,
  defaultLimit = 50,
  maxLimit = 100
): number {
  if (rawLimit === undefined || rawLimit === null || rawLimit === '') {
    return defaultLimit;
  }
  const parsed = typeof rawLimit === 'number' ? rawLimit : Number(rawLimit);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxLimit) {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: `limit must be an integer between 1 and ${maxLimit}.`,
    });
  }
  return parsed;
}

export function parseIfMatchVersion(
  ifMatchHeader: string | null | undefined,
  bodyExpectedVersion?: number | null
): number | undefined {
  if (bodyExpectedVersion !== undefined && bodyExpectedVersion !== null) {
    return bodyExpectedVersion;
  }
  if (!ifMatchHeader) return undefined;
  const trimmed = ifMatchHeader.trim();
  const match = /^(?:W\/)?"?v?(\d+)"?$/i.exec(trimmed);
  if (!match) {
    throw new IntegrationError({
      status: 400,
      code: 'validation_error',
      message: 'Invalid If-Match version header. Expected e.g. "v3" or "3".',
    });
  }
  return Number(match[1]);
}

export function formatETag(version: number): string {
  return `"v${version}"`;
}
