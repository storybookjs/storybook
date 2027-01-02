import { describe, expect, it } from 'vitest';

import type { EnhancedResults } from '../types.ts';
import { getSummary } from './A11ySummary.tsx';

const results = (violations: number, incomplete: number) =>
  ({
    violations: Array(violations).fill({}),
    incomplete: Array(incomplete).fill({}),
  }) as unknown as EnhancedResults;

describe('getSummary', () => {
  it.each([
    [0, 0, 'No problems found'],
    [1, 0, '1 violation'],
    [2, 3, '2 violations, 3 inconclusive'],
    [0, 1, '1 inconclusive'],
  ])('sums up %i violations and %i inconclusive checks', (violations, incomplete, expected) => {
    expect(getSummary({ status: 'ran', results: results(violations, incomplete) })).toBe(expected);
  });

  it('does not report old results while a scan runs', () => {
    expect(getSummary({ status: 'running', results: results(2, 0) })).toBe('Scanning…');
  });
});
