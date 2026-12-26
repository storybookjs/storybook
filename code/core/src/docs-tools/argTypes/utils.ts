import type { PropSummaryValue } from './docgen/index.ts';

export const MAX_TYPE_SUMMARY_LENGTH = 90;
export const MAX_DEFAULT_VALUE_SUMMARY_LENGTH = 50;

export function isTooLongForTypeSummary(value: string): boolean {
  return value.length > MAX_TYPE_SUMMARY_LENGTH;
}

export function isTooLongForDefaultValueSummary(value: string): boolean {
  return value.length > MAX_DEFAULT_VALUE_SUMMARY_LENGTH;
}

export function createSummaryValue(summary?: string, detail?: string): PropSummaryValue {
  if (summary === detail) {
    return { summary };
  }
  return { summary, detail };
}

export const normalizeNewlines = (string: string) => string.replace(/\\r\\n/g, '\\n');

/**
 * Joins enum members into a type string, spelling a `true` + `false` pair as `boolean`.
 *
 * @example
 *
 * ```ts
 * joinEnumMembers(['null', 'false', 'true']); // 'boolean | null'
 * joinEnumMembers(['"sm"', '"md"', 'null']); // '"sm" | "md" | null'
 * ```
 */
export function joinEnumMembers(members: string[]): string {
  if (!members.includes('true') || !members.includes('false')) {
    return members.join(' | ');
  }
  return ['boolean', ...members.filter((member) => member !== 'true' && member !== 'false')].join(
    ' | '
  );
}
