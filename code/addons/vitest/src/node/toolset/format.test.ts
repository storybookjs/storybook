import type { ToolsetCtx } from 'storybook/open-service';

import { describe, expect, it, vi } from 'vitest';

import {
  TEST_REPORTERS,
  type TestReporter,
  type TestRunData,
  type TestRunResult,
} from './definition.ts';
import { formatTestRun } from './format.ts';

const ctx = {
  transport: 'cli',
  origin: 'http://localhost:6006',
  getService: vi.fn() as ToolsetCtx['getService'],
} satisfies ToolsetCtx;

function status(
  storyId: string,
  value: 'success' | 'warning' | 'error' | 'unknown',
  description = ''
) {
  return { storyId, typeId: 'test', value: `status-value:${value}`, title: 'Test', description };
}

function violation(id: string, description: string, elements: string[]) {
  return {
    id,
    description,
    nodes: elements.map((html) => ({ html, impact: 'serious', failureSummary: `Fix ${id}` })),
  };
}

const contrast = 'Elements must meet minimum color contrast ratio thresholds';

// One story per kind of result: a passing check, a warning, a failing check and a failing test.
const mixedRun: TestRunResult = {
  config: {},
  componentTestStatuses: [
    status('button--primary', 'success'),
    status('button--secondary', 'success'),
    status('header--logged-in', 'success'),
    status('header--logged-out', 'success'),
    status('button--broken', 'error', 'Expected the button to be enabled'),
  ],
  a11yStatuses: [
    status('button--primary', 'warning'),
    status('button--secondary', 'warning'),
    status('header--logged-in', 'success'),
    status('header--logged-out', 'error'),
  ],
  componentTestCount: { success: 4, error: 1 },
  a11yCount: { success: 1, warning: 2, error: 1 },
  a11yReports: {
    'button--primary': [
      {
        violations: [
          violation('color-contrast', contrast, ['<b>One</b>', '<b>Two</b>']),
          violation('button-name', 'Buttons must have discernible text', ['<button></button>']),
        ],
      },
    ],
    'button--secondary': [
      { violations: [violation('color-contrast', contrast, ['<b>Three</b>'])] },
    ],
    'header--logged-in': [{ violations: [] }],
    'header--logged-out': [
      { violations: [violation('image-alt', 'Images must have alternative text', ['<img>'])] },
    ],
  },
  reports: {},
  importPaths: {
    'button--primary': './src/Button.stories.tsx',
    'button--secondary': './src/Button.stories.tsx',
    'button--broken': './src/Button.stories.tsx',
    'header--logged-in': './src/Header.stories.tsx',
    'header--logged-out': './src/Header.stories.tsx',
  },
  unhandledErrors: [],
};

function report(
  reporter: TestReporter,
  {
    result = {},
    a11y = true,
    transport = 'cli',
  }: {
    result?: Partial<TestRunResult>;
    a11y?: boolean;
    transport?: ToolsetCtx['transport'];
  } = {}
) {
  const data: TestRunData = { status: 'completed', result: { ...mixedRun, ...result }, a11y };
  return formatTestRun(data, { ...ctx, transport }, { a11yEnabled: true, reporter });
}

const passingRun = {
  componentTestStatuses: mixedRun.componentTestStatuses.slice(0, 4),
  componentTestCount: { success: 4, error: 0 },
  a11yStatuses: [],
  a11yCount: { success: 0, warning: 0, error: 0 },
  a11yReports: {},
} satisfies Partial<TestRunResult>;

const failures = `## Failing Stories

### header--logged-out

The accessibility check failed; see Accessibility Violations below.

### button--broken

Expected the button to be enabled`;

const failingChecks = `## Accessibility Violations

### header--logged-out - image-alt

Images must have alternative text

#### Affected Elements
- **Impact**: serious
  **Message**: Fix image-alt
  **Element**: <img>`;

const verdict = `## Result

Failed: 1 component test failed, 1 accessibility check failed; 3 stories passed.
Accessibility: 4 stories checked; 1 without violations; 2 with violations reported as warnings, which do not fail the run; 1 failing the run. Stories with a failing component test get no accessibility result.
Accessibility violations: fix only what your change caused, and report the rest. For visual ones such as color contrast, ask before changing the design.`;

describe('minimal reporter', () => {
  it('names the rules of the accessibility warnings, and details only what fails the run', () => {
    expect(report('minimal')).toBe(`${failures}

## Accessibility Warnings

- color-contrast: button--primary, button--secondary
- button-name: button--primary

For the affected elements, run \`npx storybook tools test run <story file> --reporter verbose\`.

${failingChecks}

${verdict}`);
  });

  it('prints only the result of a run in which everything passes', () => {
    expect(report('minimal', { result: passingRun })).toBe(`## Result

Passed: 4 component tests passed.
Accessibility: not checked.`);
  });

  it('spells the run of one story file as an MCP call over MCP', () => {
    expect(report('minimal', { transport: 'mcp' })).toContain(
      'For the affected elements, call `test-run` with `files: ["<story file>"], reporter: "verbose"`.'
    );
  });

  it('names a story once per rule when several of its checks break that rule', () => {
    const { a11yReports } = mixedRun;
    const twice = [...a11yReports['button--secondary'], ...a11yReports['button--secondary']];

    expect(
      report('minimal', { result: { a11yReports: { 'button--secondary': twice } } })
    ).toContain('- color-contrast: button--secondary\n');
  });
});

describe('default reporter', () => {
  it('counts the stories per file, and gives each accessibility warning one line', () => {
    expect(report('default')).toBe(`## Story Files

- src/Button.stories.tsx: 2 passed, 1 failed
- src/Header.stories.tsx: 1 passed, 1 failed

${failures}

## Accessibility Warnings

- button--primary - color-contrast: ${contrast} (2 elements)
- button--primary - button-name: Buttons must have discernible text (1 element)
- button--secondary - color-contrast: ${contrast} (1 element)

For the affected elements, run \`npx storybook tools test run <story file> --reporter verbose\`.

${failingChecks}

${verdict}`);
  });

  it('leaves out the story files when every story was skipped', () => {
    const result = {
      ...passingRun,
      componentTestStatuses: [status('button--primary', 'unknown')],
      componentTestCount: { success: 0, error: 0 },
    };

    expect(report('default', { result })).toMatch(/^## Result/);
  });

  it('leaves out the story files when the run does not name them', () => {
    expect(report('default', { result: { ...passingRun, importPaths: undefined } })).toMatch(
      /^## Result/
    );
  });
});

describe('verbose reporter', () => {
  it('lists every passing story and every element of the accessibility warnings', () => {
    expect(report('verbose')).toBe(`## Passing Stories

- button--primary
- button--secondary
- header--logged-in

## Passing Accessibility Checks

- header--logged-in

${failures}

## Accessibility Warnings

### button--primary - color-contrast

${contrast}

#### Affected Elements
- **Impact**: serious
  **Message**: Fix color-contrast
  **Element**: <b>One</b>
- **Impact**: serious
  **Message**: Fix color-contrast
  **Element**: <b>Two</b>

### button--primary - button-name

Buttons must have discernible text

#### Affected Elements
- **Impact**: serious
  **Message**: Fix button-name
  **Element**: <button></button>

### button--secondary - color-contrast

${contrast}

#### Affected Elements
- **Impact**: serious
  **Message**: Fix color-contrast
  **Element**: <b>Three</b>

${failingChecks}

${verdict}`);
  });
});

describe.each(TEST_REPORTERS)('%s reporter', (reporter) => {
  it('gives the message of an accessibility check that could not run', () => {
    const result = {
      ...passingRun,
      a11yStatuses: [status('button--primary', 'error')],
      a11yCount: { success: 0, warning: 0, error: 1 },
      a11yReports: { 'button--primary': [{ error: { message: 'axe is already running' } }] },
    };

    expect(report(reporter, { result })).toContain(`## Accessibility Violations

### button--primary - Error

axe is already running`);
  });

  it('says nothing about accessibility results when the run left them out', () => {
    expect(report(reporter, { a11y: false })).not.toMatch(
      /## (Accessibility|Passing Accessibility)|color-contrast|image-alt/
    );
  });
});
