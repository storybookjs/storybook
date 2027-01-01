import { describe, expect, it, vi } from 'vitest';

import type {
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
  DocgenResult,
} from '../../shared/open-service/services/docgen/types.ts';
import { createLazyDocgenMiddleware } from './lazy-docgen-middleware.ts';
import { forEachInput } from './provider-list.ts';

const DOWNSTREAM: DocgenPayload = {
  id: 'button',
  name: 'Downstream',
  path: './Button.stories.ts',
  description: 'From downstream',
  jsDocTags: {},
};

const OURS: DocgenPayload = {
  id: 'button',
  name: 'Button',
  path: './Button.stories.ts',
  jsDocTags: {},
  renderer: 'svelte',
};

const MERGED: DocgenPayload = {
  id: 'button',
  name: 'Button',
  path: './Button.stories.ts',
  description: 'From downstream',
  jsDocTags: {},
  renderer: 'svelte',
};

const WITH_PROPS: DocgenPayload = { ...OURS, argTypes: { label: { name: 'label' } } };

const inputFor = (
  title: string,
  {
    importPath = `./${title}.stories.ts`,
    detail,
  }: Partial<DocgenProviderInput['entry']> & {
    detail?: DocgenProviderInput['detail'];
  } = {}
): DocgenProviderInput => ({
  entry: {
    id: `${title.toLowerCase()}--primary`,
    name: 'Primary',
    title,
    type: 'story',
    subtype: 'story',
    importPath,
  },
  detail,
});

const fulfilled = (value: DocgenPayload | undefined): DocgenResult => ({
  status: 'fulfilled',
  value,
});
const downstream: DocgenProvider = forEachInput(async () => DOWNSTREAM);

// The payload a provider has for one input.
const extractOne = async (provider: DocgenProvider, input: DocgenProviderInput) => {
  const [result] = await provider([input]);
  if (result.status === 'rejected') {
    throw result.reason;
  }
  return result.value;
};

describe('createLazyDocgenMiddleware', () => {
  it.each([
    { importPath: './Button.stories.ts', storyFileTest: undefined, expected: MERGED },
    { importPath: './Button.stories.svelte', storyFileTest: undefined, expected: DOWNSTREAM },
    { importPath: './Button.stories.svelte', storyFileTest: /\.svelte$/, expected: MERGED },
    { importPath: './Button.stories.ts', storyFileTest: /\.svelte$/, expected: DOWNSTREAM },
  ])(
    '$importPath with storyFileTest $storyFileTest',
    async ({ importPath, storyFileTest, expected }) => {
      const provider = createLazyDocgenMiddleware({
        storyFileTest,
        createManager: async () => ({}),
        extract: forEachInputOfManager(async () => OURS),
      })(downstream);

      await expect(extractOne(provider, inputFor('Button', { importPath }))).resolves.toEqual(
        expected
      );
    }
  );

  describe('the inputs of one call', () => {
    it('are extracted in one call of extract, and the basic ones in one call of extractBasic', async () => {
      const payloadFor = ({ entry }: DocgenProviderInput): DocgenPayload => ({
        ...OURS,
        name: entry.title,
      });
      const extract = vi.fn(forEachInputOfManager(async (input) => payloadFor(input)));
      const extractBasic = vi.fn(
        forEachInput(async (input: DocgenProviderInput) => payloadFor(input))
      );
      const next = vi.fn(downstream);
      const provider = createLazyDocgenMiddleware({
        createManager: async () => 'manager',
        extract,
        extractBasic,
      })(next);

      const inputs = [
        inputFor('Button'),
        inputFor('Listing', { detail: 'basic' }),
        inputFor('Page', { importPath: './Page.mdx' }),
        inputFor('Card'),
      ];
      const results = await provider(inputs);

      expect(extract).toHaveBeenCalledTimes(1);
      expect(extract).toHaveBeenCalledWith('manager', [inputs[0], inputs[3]]);
      expect(extractBasic).toHaveBeenCalledTimes(1);
      expect(extractBasic).toHaveBeenCalledWith([inputs[1]]);
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(inputs);
      // One result per input, in the order of the inputs.
      expect(results).toEqual([
        fulfilled({ ...MERGED, name: 'Button' }),
        fulfilled({ ...MERGED, name: 'Listing' }),
        fulfilled(DOWNSTREAM),
        fulfilled({ ...MERGED, name: 'Card' }),
      ]);
    });

    it('each have their own failure', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extract: forEachInputOfManager(async ({ entry }) => {
          if (entry.title === 'Broken') {
            throw new Error('Broken cannot be extracted');
          }
          return OURS;
        }),
      })(downstream);

      await expect(
        provider([inputFor('Button'), inputFor('Broken'), inputFor('Card')])
      ).resolves.toEqual([
        fulfilled(MERGED),
        { status: 'rejected', reason: new Error('Broken cannot be extracted') },
        fulfilled(MERGED),
      ]);
    });

    it('all fail when the call of extract itself fails, and the others do not', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extract: async () => {
          throw new Error('The program cannot be built');
        },
        extractBasic: forEachInput(async () => OURS),
      })(downstream);

      await expect(
        provider([
          inputFor('Button'),
          inputFor('Listing', { detail: 'basic' }),
          inputFor('Page', { importPath: './Page.mdx' }),
        ])
      ).resolves.toEqual([
        { status: 'rejected', reason: new Error('The program cannot be built') },
        fulfilled(MERGED),
        fulfilled(DOWNSTREAM),
      ]);
    });
  });

  describe('extractBasic', () => {
    it('answers a basic request from source, without creating the manager', async () => {
      const createManager = vi.fn(async () => ({}));
      const provider = createLazyDocgenMiddleware({
        createManager,
        extractBasic: forEachInput(async () => OURS),
        extract: forEachInputOfManager(async () => WITH_PROPS),
      })(downstream);

      await expect(extractOne(provider, inputFor('Button', { detail: 'basic' }))).resolves.toEqual(
        MERGED
      );
      expect(createManager).not.toHaveBeenCalled();
      await expect(extractOne(provider, inputFor('Button'))).resolves.toEqual({
        ...MERGED,
        ...WITH_PROPS,
      });
    });

    it('extracts a basic request in full when the renderer has no basic docgen', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extract: forEachInputOfManager(async () => WITH_PROPS),
      })(downstream);

      await expect(extractOne(provider, inputFor('Button', { detail: 'basic' }))).resolves.toEqual({
        ...MERGED,
        ...WITH_PROPS,
      });
    });

    it('delegates a basic request downstream when there is no basic docgen for it', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBasic: forEachInput(async () => undefined),
        extract: forEachInputOfManager(async () => WITH_PROPS),
      })(downstream);

      await expect(extractOne(provider, inputFor('Button', { detail: 'basic' }))).resolves.toEqual(
        DOWNSTREAM
      );
    });

    it('fails a basic request whose basic docgen throws, as a full request fails', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBasic: forEachInput(async () => {
          throw new Error('The story file cannot be read');
        }),
        extract: forEachInputOfManager(async () => WITH_PROPS),
      })(downstream);

      await expect(extractOne(provider, inputFor('Button', { detail: 'basic' }))).rejects.toThrow(
        'The story file cannot be read'
      );
    });
  });

  it('joins its payload with the one from downstream as `merge` says', async () => {
    const FAILED: DocgenPayload = { ...OURS, error: { name: 'Error', message: 'No component' } };
    const provider = createLazyDocgenMiddleware({
      createManager: async () => ({}),
      extract: forEachInputOfManager(async ({ entry }) =>
        entry.title === 'Broken' ? FAILED : OURS
      ),
      // The payload from downstream wins over an error of this middleware.
      merge: (ours, below) => (ours.error ? (below ?? ours) : { ...below, ...ours }),
    })(downstream);

    await expect(provider([inputFor('Button'), inputFor('Broken')])).resolves.toEqual([
      fulfilled(MERGED),
      fulfilled(DOWNSTREAM),
    ]);
  });
});

// An `extract` that extracts one input per call of `extractOne`, whatever the manager.
function forEachInputOfManager(
  extractOne: (input: DocgenProviderInput) => Promise<DocgenPayload | undefined>
) {
  return (_manager: unknown, inputs: readonly DocgenProviderInput[]) =>
    forEachInput(extractOne)(inputs);
}

describe('the dependencies of a payload', () => {
  const ours = ['/repo/Button.tsx'];
  const below = ['/repo/docs.json'];
  const providerOf =
    (files: string[] | undefined, value?: DocgenPayload): DocgenProvider =>
    async (inputs) =>
      inputs.map(() => ({ ...fulfilled(value), dependencies: files && { files } }));
  const middlewareOf = (files: string[] | undefined) =>
    createLazyDocgenMiddleware({
      createManager: async () => ({}),
      extract: async (_, inputs) => providerOf(files, OURS)(inputs),
    });

  it.each([
    { name: 'both', ours, below, expected: [...ours, ...below] },
    { name: 'ours over a provider that reads nothing', ours, below: [], expected: ours },
    { name: 'none when ours are unknown', ours: undefined, below, expected: undefined },
    { name: 'none when those below are unknown', ours, below: undefined, expected: undefined },
  ])('are $name', async ({ ours, below, expected }) => {
    const [result] = await middlewareOf(ours)(providerOf(below))([inputFor('Button')]);

    expect(result.dependencies?.files).toEqual(expected);
  });
});
