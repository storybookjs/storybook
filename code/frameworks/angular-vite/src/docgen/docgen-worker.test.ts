import { forEachInput, forOneInput } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenPayload, DocgenProvider, IndexEntry } from 'storybook/internal/types';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDocgenPayload } from './build-docgen.ts';
import { createDocgenProvider } from './docgen-worker.ts';

// A structural fake keeps these tests runnable without a real TypeScript-backed analyzer.
const { analyzer } = vi.hoisted(() => {
  class FakeAngularComponentMetaManager {
    startWatching = vi.fn();
    recycleIfHeapPressured = vi.fn();
    extractComponentMeta = vi.fn();
    ensureFiles = vi.fn();
    getTsconfigs = vi.fn(() => []);
    getIncludedFiles = vi.fn(() => []);
    typescript: unknown;

    constructor(typescript: unknown) {
      state.constructions += 1;
      if (state.failConstruction) {
        throw new Error('the analyzer refused to start');
      }
      this.typescript = typescript;
      state.instances.push(this);
    }
  }

  const state = {
    FakeAngularComponentMetaManager,
    instances: [] as InstanceType<typeof FakeAngularComponentMetaManager>[],
    constructions: 0,
    failConstruction: false,
  };
  return { analyzer: state };
});

vi.mock('@storybook/angular-cm', () => ({
  AngularComponentMetaManager: analyzer.FakeAngularComponentMetaManager,
}));
// These tests cover the middleware chain, not payload building.
vi.mock('./build-docgen.ts', () => ({
  buildDocgenPayload: vi.fn(),
  componentFilesOf: vi.fn((input: { entry: IndexEntry }) => [`/src/${input.entry.title}.ts`]),
}));
vi.mock(import('storybook/internal/node-logger'), { spy: true });

beforeEach(() => {
  analyzer.instances = [];
  analyzer.constructions = 0;
  analyzer.failConstruction = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const entry: IndexEntry = {
  id: 'button--default',
  name: 'Default',
  title: 'Button',
  type: 'story',
  subtype: 'story',
  importPath: './button.stories.ts',
};

const ours: DocgenPayload = {
  id: 'button',
  name: 'ButtonComponent',
  path: './button.stories.ts',
  jsDocTags: {},
  argTypes: { label: { name: 'label' } },
};

const downstream: DocgenPayload = {
  id: 'button',
  name: 'Downstream',
  path: './button.stories.ts',
  jsDocTags: {},
  argTypes: { caption: { name: 'caption' } },
};

const errored: DocgenPayload = {
  id: 'button',
  name: 'ButtonComponent',
  path: './button.stories.ts',
  jsDocTags: {},
  error: { name: 'AngularComponentMetaNotFound', message: 'no metadata' },
};

const passthrough: DocgenProvider = forEachInput(async () => undefined);

describe('createDocgenProvider', () => {
  it('falls through for a file that is not a story, without creating the analyzer', async () => {
    const next = vi.fn(passthrough);

    await expect(
      forOneInput(createDocgenProvider({ propsTable: 'api' })(next))({
        entry: { ...entry, importPath: './button.component.ts' },
      })
    ).resolves.toBeUndefined();

    expect(next).toHaveBeenCalledOnce();
    expect(buildDocgenPayload).not.toHaveBeenCalled();
    expect(analyzer.constructions).toBe(0);
  });

  it('merges over downstream output on success', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(ours);

    const payload = await forOneInput(
      createDocgenProvider({ propsTable: 'api' })(
        forEachInput(async () => ({
          ...downstream,
          somethingElse: 'kept',
        }))
      )
    )({ entry });

    expect(payload).toMatchObject({ name: 'ButtonComponent', somethingElse: 'kept' });
    expect(payload?.argTypes?.label).toBeDefined();
    expect(payload?.argTypes?.caption).toBeUndefined();
  });

  it('keeps another provider`s payload when our own extraction fails', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(errored);
    const next = vi.fn<DocgenProvider>(forEachInput(async () => downstream));

    await expect(
      forOneInput(createDocgenProvider({ propsTable: 'api' })(next))({ entry })
    ).resolves.toEqual(downstream);
    expect(next).toHaveBeenCalledOnce();
  });

  it('reports its own error only when no other provider described the component', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(errored);

    await expect(
      forOneInput(createDocgenProvider({ propsTable: 'api' })(passthrough))({ entry })
    ).resolves.toEqual(errored);
  });

  it('delegates downstream when it has no payload for the component', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(undefined);
    const next = vi.fn<DocgenProvider>(forEachInput(async () => downstream));

    await expect(
      forOneInput(createDocgenProvider({ propsTable: 'api' })(next))({ entry })
    ).resolves.toEqual(downstream);
    expect(next).toHaveBeenCalledOnce();
  });

  it('lets an unexpected failure propagate, since core records it against this component', async () => {
    const failure = new TypeError('unexpected');
    vi.mocked(buildDocgenPayload).mockImplementation(() => {
      throw failure;
    });

    await expect(
      forOneInput(createDocgenProvider({ propsTable: 'api' })(passthrough))({ entry })
    ).rejects.toBe(failure);
  });

  it('owns one watching analyzer for its lifetime and recycles after each extraction', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(ours);
    const provider = forOneInput(createDocgenProvider({ propsTable: 'api' })(passthrough));

    await provider({ entry });
    await provider({ entry });

    expect(analyzer.constructions).toBe(1);
    const [manager] = analyzer.instances;
    expect(manager.startWatching).toHaveBeenCalledOnce();
    expect(manager.recycleIfHeapPressured).toHaveBeenCalledTimes(2);
    expect(manager.typescript).toMatchObject({
      api: 'compiler',
      typescript: { version: expect.any(String) },
    });
  });

  describe('with a docgenSpecifier', () => {
    beforeEach(() => {
      vi.mocked(buildDocgenPayload).mockReturnValue(ours);
    });

    it('runs the analyzer on the TypeScript it names', async () => {
      const provider = forOneInput(
        createDocgenProvider({
          propsTable: 'api',
          typeScriptSpecifier: { specifier: 'typescript-native', configDir: import.meta.dirname },
        })(passthrough)
      );

      await provider({ entry });

      expect(analyzer.instances[0].typescript).toMatchObject({ api: 'native' });
    });
  });

  it('threads a structured-cloneable options bag and the manager into the payload builder', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(ours);

    await forOneInput(
      createDocgenProvider(structuredClone({ propsTable: 'inputs' } as const))(passthrough)
    )({
      entry,
    });

    expect(buildDocgenPayload).toHaveBeenCalledExactlyOnceWith(
      { entry },
      {
        manager: analyzer.instances[0],
        options: { propsTable: 'inputs' },
        logger: expect.objectContaining({
          warn: expect.any(Function),
          debug: expect.any(Function),
        }),
        // What the components of the call share.
        resolveMetaComponent: expect.any(Function),
        compared: expect.any(Map),
      }
    );
  });

  it('passes through permanently when the analyzer cannot be created', async () => {
    analyzer.failConstruction = true;
    vi.mocked(logger.warn).mockImplementation(() => {});
    const next = vi.fn<DocgenProvider>(forEachInput(async () => downstream));
    const provider = forOneInput(createDocgenProvider({ propsTable: 'api' })(next));

    await expect(provider({ entry })).resolves.toEqual(downstream);
    await expect(provider({ entry })).resolves.toEqual(downstream);

    expect(analyzer.constructions).toBe(1);
    expect(next).toHaveBeenCalledTimes(2);
    expect(buildDocgenPayload).not.toHaveBeenCalled();
    expect(vi.mocked(logger.warn).mock.calls).toMatchInlineSnapshot(`
      [
        [
          "Angular docgen is unavailable: the component meta analyzer could not be created. the analyzer refused to start",
        ],
      ]
    `);
  });

  it('gives the analyzer the component files of the components of a call, once, and shares what they read', async () => {
    vi.mocked(buildDocgenPayload).mockReturnValue(ours);
    const provider = createDocgenProvider({ propsTable: 'api' })(passthrough);

    await provider(['Button', 'Card'].map((title) => ({ entry: { ...entry, title } })));

    expect(analyzer.instances[0].ensureFiles.mock.calls).toEqual([
      [['/src/Button.ts', '/src/Card.ts']],
    ]);
    const [button, card] = vi.mocked(buildDocgenPayload).mock.calls.map(([, context]) => context);
    expect(card.resolveMetaComponent).toBe(button.resolveMetaComponent);
    expect(card.compared).toBe(button.compared);
    expect(logger.debug).not.toHaveBeenCalled();
  });
});
