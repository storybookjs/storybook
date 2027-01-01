// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StoryContext } from 'storybook/internal/csf';

import { waitForAnimations } from 'storybook/preview-api';

import { run } from './a11yRunner.ts';
import { afterEach } from './preview.tsx';
import { getIsVitestRunning, getIsVitestStandaloneRun } from './utils.ts';

vi.mock(import('storybook/preview-api'), { spy: true });
vi.mock(import('./a11yRunner.ts'));
vi.mock(import('./utils.ts'), { spy: true });

const mockedRun = vi.mocked(run, { partial: true });

const violations = [
  {
    id: 'color-contrast',
    impact: 'serious',
    tags: '_duplicate_["args","0","reporters","0","result","passes","12","tags"]',
    description:
      'Ensures the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds',
    help: 'Elements must meet minimum color contrast ratio thresholds',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.8/color-contrast?application=axeAPI',
    nodes: [
      {
        any: [
          {
            id: 'color-contrast',
            data: {
              fgColor: '#029cfd',
              bgColor: '#f6f9fc',
              contrastRatio: 2.76,
              fontSize: '10.5pt (14px)',
              fontWeight: 'normal',
              messageKey: null,
              expectedContrastRatio: '4.5:1',
              shadowColor: '_undefined_',
            },
            relatedNodes: [
              {
                html: '<div class="css-1av19vu">',
                target: ['.css-1av19vu'],
              },
            ],
            impact: 'serious',
            message:
              'Element has insufficient color contrast of 2.76 (foreground color: #029cfd, background color: #f6f9fc, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1',
            '_constructor-name_': 'CheckResult',
          },
        ],
        all: [],
        none: [],
        impact: 'serious',
        html: '<span class="css-1mjgzsp">',
        target: ['.css-1mjgzsp'],
        failureSummary:
          'Fix any of the following:\n  Element has insufficient color contrast of 2.76 (foreground color: #029cfd, background color: #f6f9fc, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1',
      },
    ],
  },
];

describe('afterEach', () => {
  beforeEach(() => {
    vi.mocked(getIsVitestRunning).mockReturnValue(false);
    vi.mocked(waitForAnimations).mockResolvedValue(undefined);
    vi.mocked(getIsVitestStandaloneRun).mockReturnValue(true);
  });

  const createContext = (overrides: Partial<StoryContext> = {}): StoryContext =>
    ({
      viewMode: 'story',
      reporting: {
        reports: [],
        addReport: vi.fn(),
      },
      parameters: {
        a11y: {
          test: 'error',
        },
      },
      globals: {
        a11y: {},
      },
      abortSignal: new AbortController().signal,
      ...overrides,
    }) as any;

  it('should run accessibility checks and report results', async () => {
    const context = createContext();
    const result = {
      violations,
    };

    mockedRun.mockResolvedValue(result as any);

    await expect(() => afterEach(context)).rejects.toThrow();

    expect(mockedRun).toHaveBeenCalledWith(
      { ...context.parameters.a11y, options: { resultTypes: ['violations', 'incomplete'] } },
      context.id
    );

    expect(context.reporting.addReport).toHaveBeenCalledWith({
      type: 'a11y',
      version: 1,
      result,
      status: 'failed',
    });
  });

  it('should run accessibility checks and report results without throwing', async () => {
    const context = createContext();
    const result = {
      violations,
    };

    mockedRun.mockResolvedValue(result as any);
    vi.mocked(getIsVitestStandaloneRun).mockReturnValue(false);

    await afterEach(context);

    expect(mockedRun).toHaveBeenCalledWith(context.parameters.a11y, context.id);

    expect(context.reporting.addReport).toHaveBeenCalledWith({
      type: 'a11y',
      version: 1,
      result,
      status: 'failed',
    });
  });

  it('should run accessibility checks and should report them as warnings', async () => {
    const context = createContext({
      parameters: {
        a11y: {
          test: 'todo',
        },
      },
    });
    const result = {
      violations,
    };

    mockedRun.mockResolvedValue(result as any);
    vi.mocked(getIsVitestStandaloneRun).mockReturnValue(false);

    await afterEach(context);

    expect(mockedRun).toHaveBeenCalledWith(context.parameters.a11y, context.id);

    expect(context.reporting.addReport).toHaveBeenCalledWith({
      type: 'a11y',
      version: 1,
      result,
      status: 'warning',
    });
  });

  it('should report passed status when there are no violations', async () => {
    const context = createContext();
    const result = {
      violations: [],
    };
    mockedRun.mockResolvedValue(result as any);

    await afterEach(context);

    expect(mockedRun).toHaveBeenCalledWith(
      { ...context.parameters.a11y, options: { resultTypes: ['violations', 'incomplete'] } },
      context.id
    );
    expect(context.reporting.addReport).toHaveBeenCalledWith({
      type: 'a11y',
      version: 1,
      result,
      status: 'passed',
    });
  });

  it('applies standalone defaults without changing the input parameters', async () => {
    const a11y = {
      context: '#storybook-root',
      config: { rules: [{ id: 'region', enabled: false }] },
      options: { runOnly: ['button-name'] },
    };
    const original = structuredClone(a11y);
    const context = createContext({ parameters: { a11y } });
    mockedRun.mockResolvedValue({ violations: [] });

    await afterEach(context);

    expect(mockedRun).toHaveBeenCalledWith(
      { ...a11y, options: { runOnly: ['button-name'], resultTypes: ['violations', 'incomplete'] } },
      context.id
    );
    expect(a11y).toEqual(original);
  });

  it.each([undefined, {}, { options: { resultTypes: undefined } }])(
    'applies standalone defaults when resultTypes is omitted: %j',
    async (a11y) => {
      const context = createContext({ parameters: { a11y } });
      mockedRun.mockResolvedValue({ violations: [] });

      await afterEach(context);

      expect(mockedRun).toHaveBeenCalledWith(
        { options: { resultTypes: ['violations', 'incomplete'] } },
        context.id
      );
    }
  );

  it.each([{ resultTypes: ['passes'] }, { resultTypes: [] }])(
    'preserves explicit standalone resultTypes: $resultTypes',
    async ({ resultTypes }) => {
      const context = createContext({ parameters: { a11y: { options: { resultTypes } } } });
      mockedRun.mockResolvedValue({ violations: [] });

      await afterEach(context);

      expect(mockedRun).toHaveBeenCalledWith(context.parameters.a11y, context.id);
    }
  );

  it('should not run accessibility checks when disable is true', async () => {
    const context = createContext({
      parameters: {
        a11y: {
          disable: true,
        },
      },
    });

    await afterEach(context);

    expect(mockedRun).not.toHaveBeenCalled();
    expect(context.reporting.addReport).not.toHaveBeenCalled();
  });

  it('should not run accessibility checks when globals manual is true', async () => {
    const context = createContext({
      globals: {
        a11y: {
          manual: true,
        },
      },
    });

    await afterEach(context);

    expect(mockedRun).not.toHaveBeenCalled();
    expect(context.reporting.addReport).not.toHaveBeenCalled();
  });

  it('should not run accessibility checks when parameters.a11y.test is "off"', async () => {
    const context = createContext({
      parameters: {
        a11y: {
          test: 'off',
        },
      },
    });

    await afterEach(context);

    expect(mockedRun).not.toHaveBeenCalled();
    expect(context.reporting.addReport).not.toHaveBeenCalled();
  });

  it('should report error when run throws an error', async () => {
    const context = createContext();
    const error = new Error('Test error');
    mockedRun.mockRejectedValue(error);

    await expect(() => afterEach(context)).rejects.toThrow();
    expect(getIsVitestStandaloneRun).toHaveBeenCalledTimes(1);

    expect(mockedRun).toHaveBeenCalledWith(
      { ...context.parameters.a11y, options: { resultTypes: ['violations', 'incomplete'] } },
      context.id
    );
    expect(context.reporting.addReport).toHaveBeenCalledWith({
      type: 'a11y',
      version: 1,
      result: {
        error,
      },
      status: 'failed',
    });
  });

  it('should wait for animations to finish before running accessibility checks', async () => {
    const context = createContext();
    let finishAnimations = () => {};
    vi.mocked(waitForAnimations).mockReturnValue(
      new Promise<void>((resolve) => {
        finishAnimations = resolve;
      })
    );
    mockedRun.mockResolvedValue({ violations: [] } as any);

    const finished = afterEach(context);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockedRun).not.toHaveBeenCalled();

    finishAnimations();
    await finished;

    expect(waitForAnimations).toHaveBeenCalledWith(context.abortSignal);
    expect(mockedRun).toHaveBeenCalledOnce();
  });

  it('should not run accessibility checks when the story is aborted while waiting for animations', async () => {
    const abortController = new AbortController();
    const context = createContext({ abortSignal: abortController.signal });
    vi.mocked(waitForAnimations).mockImplementation(async () => abortController.abort());

    await afterEach(context);

    expect(mockedRun).not.toHaveBeenCalled();
    expect(context.reporting.addReport).not.toHaveBeenCalled();
  });

  it('should run accessibility checks without waiting for animations in Vitest browser mode', async () => {
    vi.stubGlobal('__vitest_browser__', true);
    const context = createContext();
    mockedRun.mockResolvedValue({ violations: [] } as any);

    await afterEach(context);

    expect(waitForAnimations).not.toHaveBeenCalled();
    expect(mockedRun).toHaveBeenCalledOnce();
  });

  it('should not run in docs mode', async () => {
    const context = createContext({
      viewMode: 'docs',
    });

    await afterEach(context);

    expect(mockedRun).not.toHaveBeenCalled();
    expect(context.reporting.addReport).not.toHaveBeenCalled();
  });
});
