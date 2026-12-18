import type { RunOptions, Spec } from 'axe-core';
import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addons } from 'storybook/preview-api';
import { toHaveNoViolations } from 'vitest-axe/matchers';
import type * as PreviewApi from 'storybook/preview-api';

import { EVENTS } from './constants.ts';
import {
  type A11yEngineInput,
  assertA11yEngine,
  defineA11yEngine,
  normalizeEngineResults,
} from './engine.ts';

const { axeMock, documentMock } = vi.hoisted(() => ({
  documentMock: {
    body: {},
    getElementById: vi.fn(),
    location: { pathname: '/iframe.html', href: 'http://localhost/iframe.html' },
  },
  axeMock: { reset: vi.fn(), configure: vi.fn(), run: vi.fn() },
}));

vi.mock('axe-core', () => ({ default: axeMock }));
vi.mock('storybook/preview-api');

const emptyResults = { violations: [], incomplete: [], passes: [] };

const fakeEngine = (name = 'fake-checker') => {
  const run = vi.fn().mockResolvedValue({
    violations: [
      {
        id: 'fake_rule',
        help: 'Fake help',
        helpUrl: 'https://example.com/fake_rule',
        nodes: [{ target: ['button'] }],
      },
    ],
    incomplete: [],
    passes: [],
  });
  return { engine: defineA11yEngine({ name, version: '1.2.3', run }), run };
};

describe('defineA11yEngine', () => {
  it('rejects a definition without a name or run function', () => {
    expect(() => defineA11yEngine({ name: '', run: async () => emptyResults })).toThrow(TypeError);
    expect(() => defineA11yEngine({ name: 'x' } as never)).toThrow(TypeError);
  });

  it('rejects a spread copy of an engine', () => {
    const { engine } = fakeEngine();

    expect(() => assertA11yEngine({ ...engine, name: 'renamed' }, 'x')).toThrow(/defineA11yEngine/);
  });

  it('rejects an Object.create copy of an engine', () => {
    const { engine } = fakeEngine();

    expect(() => assertA11yEngine(Object.create(engine), 'x')).toThrow(/defineA11yEngine/);
  });

  it('serializes to its name and version only', () => {
    expect(JSON.parse(JSON.stringify({ engine: fakeEngine().engine }))).toEqual({
      engine: { name: 'fake-checker', version: '1.2.3' },
    });
  });

  it('replaces an engine instead of merging two when parameters combine', async () => {
    const first = fakeEngine('first').engine;
    const second = fakeEngine('second').engine;

    const { combineParameters } = await vi.importActual<typeof PreviewApi>('storybook/preview-api');
    const combined = combineParameters(
      { a11y: { engine: first, test: 'todo' } },
      { a11y: { engine: second } }
    );

    expect(combined.a11y.engine).toBe(second);
    expect(combined.a11y.test).toBe('todo');
  });
});

describe('normalizeEngineResults', () => {
  beforeEach(() => {
    vi.stubGlobal('document', documentMock);
  });

  it('fills in the axe-core fields an engine leaves out', () => {
    const { engine } = fakeEngine();

    const results = normalizeEngineResults(
      {
        violations: [{ id: 'r', help: 'Help text', nodes: [{ target: ['div'] }] }],
        incomplete: [],
        passes: [],
      },
      engine
    );

    expect(results.testEngine).toEqual({ name: 'fake-checker', version: '1.2.3' });
    expect(results.inapplicable).toEqual([]);
    expect(results.violations[0]).toMatchObject({
      id: 'r',
      help: 'Help text',
      description: 'Help text',
      tags: [],
      impact: null,
      helpUrl: '',
      nodes: [{ target: ['div'], html: 'div', any: [], all: [], none: [] }],
    });
  });

  it('keeps the testEngine an engine reports itself', () => {
    const { engine } = fakeEngine();

    const results = normalizeEngineResults(
      { ...emptyResults, testEngine: { name: 'axe-core', version: '4.10.0' } },
      engine
    );

    expect(results.testEngine).toEqual({ name: 'axe-core', version: '4.10.0' });
  });

  it('throws a clear error when a result group is missing', () => {
    const { engine } = fakeEngine();

    expect(() => normalizeEngineResults({ violations: [] }, engine)).toThrow(
      /"fake-checker" returned no `incomplete` array/
    );
  });
});

describe('normalizeEngineResults on partial nodes', () => {
  const { engine } = fakeEngine();

  beforeEach(() => {
    vi.stubGlobal('document', documentMock);
  });

  it('fills node fields that an engine sets to undefined', () => {
    const results = normalizeEngineResults(
      {
        violations: [
          {
            id: 'r',
            nodes: [{ target: ['#a'], html: undefined, any: undefined, impact: undefined }],
          },
        ],
        incomplete: [],
        passes: [],
      },
      engine
    );

    expect(results.violations[0].nodes[0]).toMatchObject({
      target: ['#a'],
      html: '#a',
      impact: null,
      any: [],
      all: [],
      none: [],
    });
  });

  it('builds a failure summary for violations and incomplete results only', () => {
    const results = normalizeEngineResults(
      {
        violations: [
          {
            id: 'r',
            help: 'Rule help',
            nodes: [
              { target: ['#a'] },
              {
                target: ['#b'],
                any: [
                  {
                    id: 'c',
                    impact: 'serious',
                    message: 'Check failed',
                    data: null,
                    relatedNodes: [],
                  },
                ],
              },
            ],
          },
        ],
        incomplete: [{ id: 'r', help: 'Rule help', nodes: [{ target: ['#c'] }] }],
        passes: [{ id: 'r', nodes: [{ target: ['#d'] }] }],
      },
      engine
    );

    expect(results.violations[0].nodes.map((node) => node.failureSummary)).toEqual([
      'Rule help',
      'Check failed',
    ]);
    expect(results.incomplete[0].nodes[0].failureSummary).toBe('Rule help');
    expect(results.passes[0].nodes[0]).not.toHaveProperty('failureSummary');
  });

  it('accepts rules without nodes, such as inapplicable rules', () => {
    const results = normalizeEngineResults(
      { ...emptyResults, inapplicable: [{ id: 'not-applied' }] },
      engine
    );

    expect(results.inapplicable[0].nodes).toEqual([]);
  });

  it('reports a violation without nodes on the whole document, so the Vitest matcher fails', () => {
    const results = normalizeEngineResults(
      { ...emptyResults, violations: [{ id: 'page-title', help: 'Pages need a title' }] },
      engine
    );

    expect(results.violations[0].nodes).toMatchObject([{ target: ['html'] }]);
    // @ts-expect-error vitest-axe declares this export as a type only
    expect(toHaveNoViolations(results).pass).toBe(false);
  });

  it('fills report fields that an engine sets to undefined', () => {
    const results = normalizeEngineResults(
      { ...emptyResults, timestamp: undefined, testEnvironment: undefined, url: undefined },
      engine
    );

    expect(results.timestamp).toEqual(expect.any(String));
    expect(results.url).toBe('http://localhost/iframe.html');
    expect(results.testEnvironment).toMatchObject({ userAgent: '' });
  });
});

describe('a11yRunner with a custom engine', () => {
  let mockChannel: { on: Mock; emit: Mock };

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal('document', documentMock);
    documentMock.getElementById.mockReturnValue(null);
    axeMock.run.mockResolvedValue({ ...emptyResults, inapplicable: [] });

    mockChannel = { on: vi.fn(), emit: vi.fn() };
    vi.mocked(addons.getChannel).mockReturnValue(
      mockChannel as unknown as ReturnType<typeof addons.getChannel>
    );
  });

  it('runs axe-core when no engine is set', async () => {
    const { run } = await import('./a11yRunner.ts');

    const results = await run({}, 'story--one');

    expect(axeMock.run).toHaveBeenCalledOnce();
    expect(results.testEngine.name).toBe('axe-core');
  });

  it('runs the configured engine and never loads axe-core', async () => {
    const { run } = await import('./a11yRunner.ts');
    const { engine, run: engineRun } = fakeEngine();

    const results = await run(
      { engine, config: { rules: [{ id: 'fake_rule', enabled: true }] }, options: {} },
      'story--one'
    );

    expect(axeMock.run).not.toHaveBeenCalled();
    expect(engineRun).toHaveBeenCalledWith({
      storyId: 'story--one',
      context: {
        include: documentMock.body,
        exclude: ['.sb-wrapper', '#storybook-docs', '#storybook-highlights-root'],
      },
      config: { rules: [{ id: 'fake_rule', enabled: true }] },
      options: {},
    });
    expect(results.testEngine.name).toBe('fake-checker');
    expect(results.violations[0].nodes[0]).toMatchObject({
      id: 'violations.fake_rule.1',
      linkPath: expect.stringContaining('a11ySelection=violations.fake_rule.1'),
    });
  });

  it('hides the highlight overlay until each queued check settles', async () => {
    const { run } = await import('./a11yRunner.ts');
    const highlightsRoot = { style: { display: '' } };
    documentMock.getElementById.mockReturnValue(highlightsRoot);
    const displayDuringChecks: string[] = [];
    const engine = defineA11yEngine({
      name: 'slow',
      run: async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        displayDuringChecks.push(highlightsRoot.style.display);
        return emptyResults;
      },
    });
    axeMock.run.mockImplementation(async () => {
      displayDuringChecks.push(highlightsRoot.style.display);
      return { ...emptyResults, inapplicable: [] };
    });

    await Promise.all([run({ engine }, 'story--one'), run({}, 'story--two')]);

    expect(displayDuringChecks).toEqual(['none', 'none']);
    expect(highlightsRoot.style.display).toBe('');
  });

  it('rejects an engine that was not created with defineA11yEngine', async () => {
    const { run } = await import('./a11yRunner.ts');

    await expect(
      run({ engine: { name: 'plain', run: async () => emptyResults } as never }, 'story--one')
    ).rejects.toThrow(/defineA11yEngine/);
  });
});

describe('manual run from the panel', () => {
  let mockChannel: { on: Mock; emit: Mock };

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal('document', documentMock);
    documentMock.getElementById.mockReturnValue(null);
    axeMock.run.mockResolvedValue({ ...emptyResults, inapplicable: [] });
    mockChannel = { on: vi.fn(), emit: vi.fn() };
    vi.mocked(addons.getChannel).mockReturnValue(
      mockChannel as unknown as ReturnType<typeof addons.getChannel>
    );
  });

  const manualRun = async (storyId: string, serialized: unknown) => {
    await import('./a11yRunner.ts');
    const handler = mockChannel.on.mock.calls.find(([event]) => event === EVENTS.MANUAL)![1];
    await handler(storyId, serialized);
  };

  it('asks for a reload when the story never reached beforeEach', async () => {
    const { engine } = fakeEngine();

    await manualRun('story--two', JSON.parse(JSON.stringify({ engine })));

    expect(mockChannel.emit).toHaveBeenCalledWith(
      EVENTS.ERROR,
      expect.objectContaining({
        message: expect.stringContaining('"fake-checker" is not loaded for story "story--two"'),
      })
    );
  });

  it('uses the engine that the preview beforeEach recorded, not the serialized copy', async () => {
    const { beforeEach: previewBeforeEach } = await import('./preview.tsx');
    const { engine, run: engineRun } = fakeEngine();
    await previewBeforeEach({ id: 'story--two', parameters: { a11y: { engine } } } as never);

    await manualRun('story--two', JSON.parse(JSON.stringify({ engine })));

    expect(engineRun).toHaveBeenCalledOnce();
    expect(mockChannel.emit).toHaveBeenCalledWith(EVENTS.RESULT, expect.anything(), 'story--two');
  });

  it.each([
    ['an empty placeholder', {}],
    ['no parameters', undefined],
  ])(
    'does not run axe-core for a story that never rendered when the manager sends %s',
    async (_, serialized) => {
      await manualRun('story--unprepared', serialized);

      expect(axeMock.run).not.toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(
        EVENTS.ERROR,
        expect.objectContaining({
          message: expect.stringContaining('not loaded for story "story--unprepared"'),
        })
      );
    }
  );

  it('runs axe-core with the manager copy when no engine is set', async () => {
    await manualRun('story--two', { config: {}, options: {} });

    expect(axeMock.run).toHaveBeenCalledOnce();
    expect(mockChannel.emit).toHaveBeenCalledWith(EVENTS.RESULT, expect.anything(), 'story--two');
  });
});

describe('engine option on the addon', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.mocked(addons.getChannel).mockReturnValue({ on: vi.fn(), emit: vi.fn() } as never);
  });

  it('keeps the default annotations without an engine', async () => {
    const { default: a11yAddon } = await import('./index.ts');

    expect(a11yAddon().parameters).toEqual({ a11y: { test: 'todo' } });
  });

  it('sets the engine for every story', async () => {
    const { default: a11yAddon } = await import('./index.ts');
    const { engine } = fakeEngine();

    const addon = a11yAddon({ engine });

    expect(addon.parameters).toEqual({ a11y: { test: 'todo', engine } });
    expect(addon.afterEach).toBeTypeOf('function');
  });

  it('lets parameters.a11y.engine override the option', async () => {
    const { default: a11yAddon } = await import('./index.ts');
    const { combineParameters } = await vi.importActual<typeof PreviewApi>('storybook/preview-api');
    const fromOption = fakeEngine('from-option').engine;
    const fromParameter = fakeEngine('from-parameter').engine;

    const combined = combineParameters(a11yAddon({ engine: fromOption }).parameters, {
      a11y: { engine: fromParameter },
    });

    expect(combined.a11y.engine).toBe(fromParameter);
  });

  it('rejects an Object.create copy of an engine', async () => {
    const { default: a11yAddon } = await import('./index.ts');

    expect(() => a11yAddon({ engine: Object.create(fakeEngine().engine) })).toThrow(
      /defineA11yEngine/
    );
  });

  it('rejects an engine that was not created with defineA11yEngine', async () => {
    const { default: a11yAddon } = await import('./index.ts');

    expect(() =>
      a11yAddon({ engine: { name: 'plain', run: async () => emptyResults } as never })
    ).toThrow(/defineA11yEngine/);
  });
});

describe('createAxeEngine', () => {
  const input = (config: Spec = {}, options: RunOptions = {}): A11yEngineInput => ({
    storyId: 'story--one',
    context: 'body',
    config,
    options,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    axeMock.run.mockResolvedValue({
      ...emptyResults,
      inapplicable: [],
      testEngine: { name: 'axe-core', version: '4.10.0' },
    });
  });

  it('reports its own name with the version of the axe build', async () => {
    const { createAxeEngine } = await import('./engines/axe.ts');

    const results = await createAxeEngine({ name: 'axe-acme' }).run(input());

    expect(results.testEngine).toEqual({ name: 'axe-acme', version: '4.10.0' });
  });

  it('runs the axe build that load returns', async () => {
    const { createAxeEngine } = await import('./engines/axe.ts');
    const fork = { ...axeMock, run: vi.fn().mockResolvedValue({ ...emptyResults }) };

    await createAxeEngine({ load: async () => fork as never }).run(input());

    expect(fork.run).toHaveBeenCalledOnce();
    expect(axeMock.run).not.toHaveBeenCalled();
  });

  it('lets its config turn a default-disabled rule back on under runOnly', async () => {
    const { createAxeEngine } = await import('./engines/axe.ts');
    const engine = createAxeEngine({ config: { rules: [{ id: 'region', enabled: true }] } });

    await engine.run(input({}, { runOnly: ['wcag2a'] }));

    expect(axeMock.run).toHaveBeenCalledWith(expect.anything(), { runOnly: ['wcag2a'] });
  });
});
