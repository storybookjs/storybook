import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute } from 'node:path';

import { expect, it, vi } from 'vitest';

import type { ReportNode } from 'istanbul-lib-report';

import StorybookCoverageReporter, {
  type StorybookCoverageReporterOptions,
} from './coverage-reporter.ts';
import type { TestManager } from './test-manager.ts';
import { getCoverageReporterId } from './vitest-manager.ts';

const BUILT = existsSync(new URL('../../dist/node/coverage-reporter.js', import.meta.url));

it.runIf(process.env.CI)('is built before the loader tests run', () => {
  expect(BUILT).toBe(true);
});

it.runIf(BUILT)('resolves the coverage reporter to an absolute file path', () => {
  const reporterId = getCoverageReporterId();

  // Vitest 5 imports a custom reporter only when path.isAbsolute is true, so the id is a file path.
  expect(isAbsolute(reporterId)).toBe(true);
  expect(existsSync(reporterId)).toBe(true);
});

it.runIf(BUILT).each([
  [
    'Vitest 4',
    (reporterId: string, options: StorybookCoverageReporterOptions) =>
      createRequire(import.meta.url)('istanbul-reports').create(reporterId, options),
  ],
  [
    'Vitest 5',
    async (reporterId: string, options: StorybookCoverageReporterOptions) =>
      (await import('@vitest/istanbul-lib-report')).createAsync(reporterId, options),
  ],
])('loads the built coverage reporter through the %s loader', async (_version, load) => {
  const summaries: unknown[] = [];
  const testManager = {
    onCoverageCollected: (summary: unknown) => summaries.push(summary),
    vitestManager: { vitest: { config: { coverage: { watermarks: { statements: [50, 90] } } } } },
  } as unknown as TestManager;
  const reporter = await load(getCoverageReporterId(), {
    getTestManager: () => testManager,
  });

  reporter.onSummary({
    isRoot: () => true,
    getCoverageSummary: () => ({ data: { statements: { pct: 87.4 } } }),
  });

  expect(summaries).toEqual([{ percentage: 87, status: 'warning' }]);
});

it.each([
  { percentage: 49, watermarks: [50, 90], expected: { percentage: 49, status: 'negative' } },
  { percentage: 50, watermarks: [50, 90], expected: { percentage: 50, status: 'warning' } },
  { percentage: 89.5, watermarks: [50, 90], expected: { percentage: 90, status: 'positive' } },
  { percentage: 79.4, watermarks: undefined, expected: { percentage: 79, status: 'warning' } },
  { percentage: 80, watermarks: [], expected: { percentage: 80, status: 'positive' } },
  { percentage: 60, watermarks: [60], expected: { percentage: 60, status: 'warning' } },
])(
  'reports $expected for $percentage with watermarks $watermarks',
  ({ percentage, watermarks, expected }) => {
    const onCoverageCollected = vi.fn();
    const testManager = {
      onCoverageCollected,
      vitestManager: {
        vitest: { config: { coverage: { watermarks: { statements: watermarks } } } },
      },
    } as unknown as TestManager;
    const reporter = new StorybookCoverageReporter({ getTestManager: () => testManager });
    reporter.onSummary({
      isRoot: () => true,
      getCoverageSummary: () => ({ data: { statements: { pct: percentage } } }),
    } as unknown as ReportNode);
    expect(onCoverageCollected).toHaveBeenCalledExactlyOnceWith(expected);
  }
);

it('ignores nested coverage summaries', () => {
  const onCoverageCollected = vi.fn();
  const reporter = new StorybookCoverageReporter({
    getTestManager: () => ({ onCoverageCollected }) as unknown as TestManager,
  });
  reporter.onSummary({ isRoot: () => false } as ReportNode);
  expect(onCoverageCollected).not.toHaveBeenCalled();
});
