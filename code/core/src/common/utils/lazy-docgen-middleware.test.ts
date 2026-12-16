import { describe, expect, it, vi } from 'vitest';

import type {
  DocgenPayload,
  DocgenProvider,
  DocgenProviderInput,
} from '../../shared/open-service/services/docgen/types.ts';
import { type ExportReader, exportIndexOf } from './follow-export.ts';
import { type DocgenResult, createLazyDocgenMiddleware } from './lazy-docgen-middleware.ts';
import { createModuleResolver } from './module-resolver.ts';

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
        extract: async () => OURS,
      })(async () => DOWNSTREAM);

      await expect(
        provider({
          entry: {
            id: 'button--primary',
            name: 'Primary',
            title: 'Button',
            type: 'story',
            subtype: 'story',
            importPath,
          },
        })
      ).resolves.toEqual(expected);
    }
  );

  describe('extractBasic', () => {
    const entry = {
      id: 'button--primary',
      name: 'Primary',
      title: 'Button',
      type: 'story',
      subtype: 'story',
      importPath: './Button.stories.ts',
    } as const;
    const WITH_PROPS: DocgenPayload = { ...OURS, argTypes: { label: { name: 'label' } } };

    it('answers a basic request from source, without creating the manager', async () => {
      const createManager = vi.fn(async () => ({}));
      const provider = createLazyDocgenMiddleware({
        createManager,
        extractBasic: async () => OURS,
        extract: async () => WITH_PROPS,
      })(async () => DOWNSTREAM);

      await expect(provider({ entry, detail: 'basic' })).resolves.toEqual(MERGED);
      expect(createManager).not.toHaveBeenCalled();
      await expect(provider({ entry })).resolves.toEqual({ ...MERGED, ...WITH_PROPS });
    });

    it('extracts a basic request in full when the renderer has no basic docgen', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extract: async () => WITH_PROPS,
      })(async () => DOWNSTREAM);

      await expect(provider({ entry, detail: 'basic' })).resolves.toEqual({
        ...MERGED,
        ...WITH_PROPS,
      });
    });

    it('delegates a basic request downstream when there is no basic docgen for it', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBasic: async () => undefined,
        extract: async () => WITH_PROPS,
      })(async () => DOWNSTREAM);

      await expect(provider({ entry, detail: 'basic' })).resolves.toEqual(DOWNSTREAM);
    });

    it('fails a basic request whose basic docgen throws, as a full request fails', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBasic: async () => {
          throw new Error('The story file cannot be read');
        },
        extract: async () => WITH_PROPS,
      })(async () => DOWNSTREAM);

      await expect(provider({ entry, detail: 'basic' })).rejects.toThrow(
        'The story file cannot be read'
      );
    });

    it.each(['basic', 'full'] as const)(
      'extracts the %s requests that arrive together as one batch of reads, and later ones as the next',
      async (detail) => {
        const reader: ExportReader = { resolver: createModuleResolver() };
        const indexes: ExportReader[] = [];
        const extractOne = async () => {
          indexes.push(exportIndexOf(reader));
          return OURS;
        };
        const provider = createLazyDocgenMiddleware({
          createManager: async () => ({}),
          extractBasic: extractOne,
          extract: extractOne,
        })(async () => DOWNSTREAM);
        const request = (title: string) => provider({ entry: { ...entry, title }, detail });

        await Promise.all(['Button', 'Card'].map(request));
        await request('Input');

        expect(indexes[1]).toBe(indexes[0]);
        expect(indexes[2]).not.toBe(indexes[0]);
      }
    );

    it.each(['basic', 'full'] as const)(
      'lets a middleware above it change a %s payload',
      async (detail) => {
        const provider = createLazyDocgenMiddleware({
          createManager: async () => ({}),
          extractBasic: async () => OURS,
          extract: async () => WITH_PROPS,
        })(async () => DOWNSTREAM);
        const describe = async (input: DocgenProviderInput) => ({
          ...(await provider(input))!,
          description: 'From above',
        });

        await expect(describe({ entry, detail })).resolves.toMatchObject({
          name: 'Button',
          description: 'From above',
        });
      }
    );
  });

  describe('extract', () => {
    const entry = {
      id: 'button--primary',
      name: 'Primary',
      title: 'Button',
      type: 'story',
      subtype: 'story',
      importPath: './Button.stories.ts',
    } as const;
    const request = (provider: DocgenProvider, title: string) =>
      provider({ entry: { ...entry, title } });

    it('answers a request without waiting for a slower one that arrived with it', async () => {
      let finishSlow = () => {};
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extract: async (_manager, input) => {
          if (input.entry.title === 'Slow') {
            await new Promise<void>((resolve) => (finishSlow = resolve));
          }
          return { ...OURS, name: input.entry.title };
        },
      })(async () => undefined);

      const slow = request(provider, 'Slow');
      await expect(request(provider, 'Fast')).resolves.toMatchObject({ name: 'Fast' });

      finishSlow();
      await expect(slow).resolves.toMatchObject({ name: 'Slow' });
    });

    it('prepares the requests that arrive together once, before it extracts any', async () => {
      const steps: string[] = [];
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        beforeBatch: async (_manager, inputs) => {
          steps.push(`before ${inputs.map((input) => input.entry.title).join(' and ')}`);
        },
        extract: async (_manager, input) => {
          steps.push(`extract ${input.entry.title}`);
          return OURS;
        },
      })(async () => undefined);

      await Promise.all(['Button', 'Card'].map((title) => request(provider, title)));

      expect(steps).toEqual(['before Button and Card', 'extract Button', 'extract Card']);
    });

    it('extracts the requests when preparing them fails', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        beforeBatch: () => {
          throw new Error('TypeScript dropped the program');
        },
        extract: async () => OURS,
      })(async () => undefined);

      await expect(request(provider, 'Button')).resolves.toEqual(OURS);
    });
  });

  describe('extractBatch', () => {
    const input = (title: string): DocgenProviderInput => ({
      entry: {
        id: `${title.toLowerCase()}--primary`,
        name: 'Primary',
        title,
        type: 'story',
        subtype: 'story',
        importPath: `./${title}.stories.ts`,
      },
    });
    const payload = (name: string): DocgenPayload => ({
      id: name.toLowerCase(),
      name,
      path: `./${name}.stories.ts`,
      jsDocTags: {},
    });
    const titles = (inputs: DocgenProviderInput[]) => inputs.map(({ entry }) => entry.title);

    it('extracts the requests that arrive together in one call', async () => {
      const extractBatch = vi.fn(async (_manager: object, inputs: DocgenProviderInput[]) =>
        inputs.map(({ entry }) => ({ status: 'fulfilled' as const, value: payload(entry.title) }))
      );
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBatch,
      })(async () => undefined);

      const results = await Promise.all(['Button', 'Card', 'Input'].map((t) => provider(input(t))));

      expect(extractBatch.mock.calls.map(([, inputs]) => titles(inputs))).toEqual([
        ['Button', 'Card', 'Input'],
      ]);
      expect(results.map((result) => result?.name)).toEqual(['Button', 'Card', 'Input']);
    });

    it('puts the requests that arrive during a batch in the next batch', async () => {
      let release = () => {};
      const firstBatchRuns = new Promise<void>((resolve) => {
        release = resolve;
      });
      const calls: string[][] = [];
      let provider = (async () => undefined) as ReturnType<
        ReturnType<typeof createLazyDocgenMiddleware>
      >;
      let late: Promise<unknown>[] = [];
      provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBatch: async (_manager, inputs) => {
          calls.push(titles(inputs));
          if (calls.length === 1) {
            late = ['Card', 'Input'].map((t) => provider(input(t)));
            release();
            await new Promise((resolve) => setImmediate(resolve));
          }
          return inputs.map(({ entry }) => ({ status: 'fulfilled', value: payload(entry.title) }));
        },
      })(async () => undefined);

      const first = provider(input('Button'));
      await firstBatchRuns;
      await Promise.all([first, ...late]);

      expect(calls).toEqual([['Button'], ['Card', 'Input']]);
    });

    it('fails every request of a batch that throws, and runs the next batch', async () => {
      const extractBatch = vi
        .fn<(manager: object, inputs: DocgenProviderInput[]) => Promise<DocgenResult[]>>()
        .mockRejectedValueOnce(new Error('batch failed'))
        .mockImplementation(async (_manager, inputs) =>
          inputs.map(({ entry }) => ({ status: 'fulfilled', value: payload(entry.title) }))
        );
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBatch,
      })(async () => undefined);

      const failed = await Promise.allSettled(['Button', 'Card'].map((t) => provider(input(t))));
      const later = await provider(input('Input'));

      expect(failed).toMatchObject([
        { status: 'rejected', reason: new Error('batch failed') },
        { status: 'rejected', reason: new Error('batch failed') },
      ]);
      expect(later?.name).toBe('Input');
    });

    it('fails only the request whose result is rejected', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBatch: async (_manager, inputs) =>
          inputs.map(({ entry }) =>
            entry.title === 'Card'
              ? { status: 'rejected', reason: new Error('no props') }
              : { status: 'fulfilled', value: payload(entry.title) }
          ),
      })(async () => undefined);

      const results = await Promise.allSettled(['Button', 'Card'].map((t) => provider(input(t))));

      expect(results).toEqual([
        { status: 'fulfilled', value: payload('Button') },
        { status: 'rejected', reason: new Error('no props') },
      ]);
    });

    it('delegates a request downstream when its result is undefined', async () => {
      const provider = createLazyDocgenMiddleware({
        createManager: async () => ({}),
        extractBatch: async (_manager, inputs) =>
          inputs.map(() => ({ status: 'fulfilled', value: undefined })),
      })(async () => DOWNSTREAM);

      await expect(provider(input('Button'))).resolves.toEqual(DOWNSTREAM);
    });
  });
});
