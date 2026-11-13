import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';

import * as v from 'valibot';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { join } from 'pathe';
import { vol } from 'memfs';

import { defineService } from './service-definition.ts';
import {
  buildStaticFiles,
  clearRegistry,
  registerService,
  writeOpenServiceStaticFiles,
} from './server.ts';
import {
  awaitedPreloadValueServiceDef,
  createSharedStaticFileServiceDef,
  type MutableRecordLookupService,
  mutableRecordLookupServiceDef,
} from './fixtures.ts';
import { docgenQueryStaticPath } from './services/docgen/paths.ts';

// Spy-only mock: keep the real `node:fs/promises` module shape, then redirect the calls used by
// the static-files writer (and this test's own `readFile` assertions) to `memfs` so disk state
// stays scoped to `vol`.
vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

beforeEach(async () => {
  vi.mocked(logger.warn).mockImplementation(() => {});

  const memfs = await vi.importActual<typeof import('memfs')>('memfs');

  vi.mocked(mkdir).mockImplementation(
    memfs.fs.promises.mkdir as unknown as typeof import('node:fs/promises').mkdir
  );
  vi.mocked(writeFile).mockImplementation(
    memfs.fs.promises.writeFile as unknown as typeof import('node:fs/promises').writeFile
  );
  vi.mocked(readFile).mockImplementation(
    memfs.fs.promises.readFile as unknown as typeof import('node:fs/promises').readFile
  );
  vi.mocked(readdir).mockImplementation(
    memfs.fs.promises.readdir as unknown as typeof import('node:fs/promises').readdir
  );
});

afterEach(() => {
  clearRegistry();
  vol.reset();
});

describe('server static builds', () => {
  describe('buildStaticFiles', () => {
    it('runs load from initial state for each input and deep-merges by path', async () => {
      registerService(awaitedPreloadValueServiceDef);

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/awaited-preload-value/state.json': {
          'entry-a': 'preloaded',
          'entry-b': 'preloaded',
        },
      });
    });

    it('uses a single staticPath for every input on one query', async () => {
      registerService(awaitedPreloadValueServiceDef);

      const store = await buildStaticFiles();

      expect(Object.keys(store)).toEqual(['internal-fixture/awaited-preload-value/state.json']);
    });

    it('skips services and queries without staticPath or staticInputs', async () => {
      registerService(mutableRecordLookupServiceDef);

      const store = await buildStaticFiles();

      expect(Object.keys(store)).toHaveLength(0);
    });

    it('deep-merges outputs from different queries that resolve to the same staticPath', async () => {
      registerService(createSharedStaticFileServiceDef());

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/shared-static-file/shared.json': {
          left: 'preloaded',
          right: 'preloaded',
        },
      });
    });

    it('uses the shared registry when static load and static inputs resolve another service', async () => {
      const sourceService = registerService(mutableRecordLookupServiceDef);
      await sourceService.commands.assignRecordField({
        entryId: 'entry-a',
        fieldKey: 'marker',
        fieldValue: 'match',
      });

      const staticLookupServiceDef = defineService({
        id: 'internal-fixture/static-build-service-lookup',
        description: 'Copies state from another registered service during static load.',
        initialState: { value: null as string | null },
        queries: {
          value: {
            description: 'Returns the value copied during static load.',
            input: v.object({ build: v.literal('once') }),
            output: v.nullable(v.string()),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async (_input, ctx) => {
              await ctx.self.commands.copyValue(undefined);
            },
            staticPath: () => 'state.json',
            staticInputs: async () => [{ build: 'once' as const }],
          },
        },
        commands: {
          copyValue: {
            description: 'Reads marker state from the lookup service in the registry.',
            input: v.undefined(),
            output: v.undefined(),
            handler: async (_input, ctx) => {
              const source = ctx.getService<MutableRecordLookupService>(
                'internal-fixture/mutable-record-lookup'
              );
              const record = source.queries.recordFields.get({
                entryId: 'entry-a',
              });

              ctx.self.setState((state) => {
                state.value = record?.marker ?? null;
              });

              return undefined;
            },
          },
        },
      });

      registerService(staticLookupServiceDef);

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/static-build-service-lookup/state.json': {
          value: 'match',
        },
      });
    });

    it('runs load tasks in parallel so one snapshot can read state another snapshot publishes', async () => {
      const readyEntryIds: string[] = [];
      const parallelSourceServiceDef = defineService({
        id: 'internal-fixture/parallel-static-input-source',
        description: 'Publishes static input ids once its own load task starts running.',
        initialState: { built: false },
        queries: {
          readyEntryIds: {
            description: 'Returns the entry ids published by the source static build task.',
            input: v.undefined(),
            output: v.array(v.string()),
            handler: () => readyEntryIds,
            load: async (_input, ctx) => {
              await Promise.resolve();
              await ctx.self.commands.publishReadyEntryIds(undefined);
            },
            staticPath: () => 'state.json',
            staticInputs: async () => [undefined],
          },
        },
        commands: {
          publishReadyEntryIds: {
            description: 'Publishes one static entry id and marks the source snapshot as built.',
            input: v.undefined(),
            output: v.undefined(),
            handler: async (_input, ctx) => {
              readyEntryIds.splice(0, readyEntryIds.length, 'entry-a');
              ctx.self.setState((state) => {
                state.built = true;
              });

              return undefined;
            },
          },
        },
      });

      const parallelLookupServiceDef = defineService({
        id: 'internal-fixture/parallel-static-input-consumer',
        description:
          'Waits for another service query to publish its static inputs before running load.',
        initialState: { value: null as string | null },
        queries: {
          value: {
            description: 'Stores one value for each id discovered through another service query.',
            input: v.object({ entryId: v.string() }),
            output: v.nullable(v.string()),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async (input, ctx) => {
              await ctx.self.commands.setValue(input);
            },
            staticPath: () => 'state.json',
          },
        },
        commands: {
          setValue: {
            description: 'Stores the discovered entry id in the consumer snapshot.',
            input: v.object({ entryId: v.string() }),
            output: v.undefined(),
            handler: async (input, ctx) => {
              ctx.self.setState((state) => {
                state.value = input.entryId;
              });

              return undefined;
            },
          },
        },
      });

      registerService(parallelSourceServiceDef);
      registerService(parallelLookupServiceDef, {
        queries: {
          value: {
            staticInputs: async (ctx) => {
              const source = ctx.getService('internal-fixture/parallel-static-input-source');

              for (let attempt = 0; attempt < 5; attempt += 1) {
                const entryIds = (await source.queries.readyEntryIds.loaded(undefined)) as string[];

                if (entryIds.length > 0) {
                  return entryIds.map((entryId) => ({ entryId }));
                }

                await Promise.resolve();
              }

              throw new Error(
                'Timed out waiting for parallel static inputs from the source service.'
              );
            },
          },
        },
      });

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/parallel-static-input-consumer/state.json': {
          value: 'entry-a',
        },
        'internal-fixture/parallel-static-input-source/state.json': {
          built: true,
        },
      });
    });

    it('normalizes custom static paths to slash-separated logical keys', async () => {
      const customPathServiceDef = defineService({
        id: 'internal-fixture/custom-static-paths',
        description: 'Exercises logical static path normalization.',
        initialState: { value: null as string | null },
        queries: {
          value: {
            description: 'Stores one custom value per static input.',
            input: v.object({
              path: v.string(),
              value: v.string(),
            }),
            output: v.nullable(v.string()),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async (input, ctx) => {
              await ctx.self.commands.setValue(input);
            },
            staticPath: (input) => input.path,
            staticInputs: async () => [
              { path: './nested/value.json', value: 'dot' },
              { path: '/rooted.json', value: 'rooted' },
              { path: 'windows\\style.json', value: 'windows' },
            ],
          },
        },
        commands: {
          setValue: {
            description: 'Stores one value while preserving the custom path from the load input.',
            input: v.object({
              path: v.string(),
              value: v.string(),
            }),
            output: v.undefined(),
            handler: async (input, ctx) => {
              ctx.self.setState((state) => {
                state.value = input.value;
              });

              return undefined;
            },
          },
        },
      });

      registerService(customPathServiceDef);

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/custom-static-paths/nested/value.json': { value: 'dot' },
        'internal-fixture/custom-static-paths/rooted.json': { value: 'rooted' },
        'internal-fixture/custom-static-paths/windows/style.json': { value: 'windows' },
      });
    });

    it('scopes staticPath values under the service id so two services cannot collide', async () => {
      const firstServiceDef = defineService({
        id: 'internal-fixture/scoped-static-path-a',
        description: 'Uses the same relative staticPath as another service.',
        initialState: { value: 'a' },
        queries: {
          value: {
            description: 'Returns one scoped value.',
            input: v.undefined(),
            output: v.string(),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async () => {},
            staticPath: () => 'state.json',
            staticInputs: async () => [undefined],
          },
        },
        commands: {},
      });

      const secondServiceDef = defineService({
        id: 'internal-fixture/scoped-static-path-b',
        description: 'Uses the same relative staticPath as another service.',
        initialState: { value: 'b' },
        queries: {
          value: {
            description: 'Returns one scoped value.',
            input: v.undefined(),
            output: v.string(),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async () => {},
            staticPath: () => 'state.json',
            staticInputs: async () => [undefined],
          },
        },
        commands: {},
      });

      registerService(firstServiceDef);
      registerService(secondServiceDef);

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/scoped-static-path-a/state.json': { value: 'a' },
        'internal-fixture/scoped-static-path-b/state.json': { value: 'b' },
      });
    });

    it('keeps building, and warns, when the load of one static input rejects', async () => {
      const failingLoadServiceDef = defineService({
        id: 'internal-fixture/failing-load',
        description: 'Fails the load of one static input after storing a partial value.',
        initialState: { values: {} as Record<string, string> },
        queries: {
          value: {
            description: 'Reads the value stored for one key.',
            input: v.object({ key: v.string() }),
            output: v.optional(v.string()),
            handler: (input, ctx) => ctx.self.state.values[input.key],
            load: async (input, ctx) => {
              await ctx.self.commands.setValue(input);
            },
            staticPath: (input) => `${input.key}.json`,
            staticInputs: async () => [{ key: 'ok' }, { key: 'broken' }],
          },
        },
        commands: {
          setValue: {
            description: 'Stores a value, then fails for the "broken" key.',
            input: v.object({ key: v.string() }),
            output: v.undefined(),
            handler: async (input, ctx) => {
              ctx.self.setState((state) => {
                state.values[input.key] = `value-${input.key}`;
              });
              if (input.key === 'broken') {
                throw new Error('load blew up');
              }
              return undefined;
            },
          },
        },
      });

      registerService(failingLoadServiceDef);

      await expect(buildStaticFiles()).resolves.toEqual({
        'internal-fixture/failing-load/ok.json': { values: { ok: 'value-ok' } },
        'internal-fixture/failing-load/broken.json': { values: { broken: 'value-broken' } },
      });
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          '"internal-fixture/failing-load/broken.json" for query "internal-fixture/failing-load.value"'
        )
      );
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('load blew up'));
    });

    it('fails the build when a command stores state that fails its output schema', async () => {
      const invalidOutputServiceDef = defineService({
        id: 'internal-fixture/invalid-output',
        description: 'Stores a value, then returns output that fails the command schema.',
        initialState: { values: {} as Record<string, string> },
        queries: {
          value: {
            description: 'Reads the value stored for one key.',
            input: v.object({ key: v.string() }),
            output: v.optional(v.string()),
            handler: (input, ctx) => ctx.self.state.values[input.key],
            load: async (input, ctx) => {
              await ctx.self.commands.setValue(input);
            },
            staticPath: (input) => `${input.key}.json`,
            staticInputs: async () => [{ key: 'only' }],
          },
        },
        commands: {
          setValue: {
            description: 'Stores a value and returns it, which the `undefined` output schema rejects.',
            input: v.object({ key: v.string() }),
            output: v.undefined(),
            handler: async (input, ctx) => {
              ctx.self.setState((state) => {
                state.values[input.key] = `value-${input.key}`;
              });
              return `value-${input.key}` as unknown as undefined;
            },
          },
        },
      });

      registerService(invalidOutputServiceDef);

      await expect(buildStaticFiles()).rejects.toThrow(
        'Invalid output for command "internal-fixture/invalid-output.setValue"'
      );
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('rejects static paths that escape the service output folder', async () => {
      const invalidPathServiceDef = defineService({
        id: 'internal-fixture/invalid-static-path',
        description: 'Attempts to escape the static snapshot root.',
        initialState: { value: null as string | null },
        queries: {
          value: {
            description: 'Uses an invalid static path.',
            input: v.object({ build: v.literal('once') }),
            output: v.nullable(v.string()),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async (_input, ctx) => {
              await ctx.self.commands.setValue(undefined);
            },
            staticPath: () => '../escape.json',
            staticInputs: async () => [{ build: 'once' as const }],
          },
        },
        commands: {
          setValue: {
            description: 'Stores one placeholder value before the invalid path is resolved.',
            input: v.undefined(),
            output: v.undefined(),
            handler: async (_input, ctx) => {
              ctx.self.setState((state) => {
                state.value = 'invalid';
              });

              return undefined;
            },
          },
        },
      });

      registerService(invalidPathServiceDef);

      await expect(buildStaticFiles()).rejects.toMatchObject({
        fromStorybook: true,
        code: 10,
        message:
          'Invalid static path "../escape.json" for query "internal-fixture/invalid-static-path.value": use a relative path with forward slashes and no ".." segments.',
      });
    });
  });

  describe('writeOpenServiceStaticFiles', () => {
    it('writes normalized snapshot files underneath outputDir/services', async () => {
      const outputDir = '/app/dist';
      const customPathServiceDef = defineService({
        id: 'internal-fixture/write-open-service-static-files',
        description: 'Writes custom static paths to disk.',
        initialState: { value: null as string | null },
        queries: {
          value: {
            description: 'Stores one custom value per static input.',
            input: v.object({
              path: v.string(),
              value: v.string(),
            }),
            output: v.nullable(v.string()),
            handler: (_input, ctx) => ctx.self.state.value,
            load: async (input, ctx) => {
              await ctx.self.commands.setValue(input);
            },
            staticPath: (input) => input.path,
            staticInputs: async () => [
              { path: './nested/value.json', value: 'dot' },
              { path: '/rooted.json', value: 'rooted' },
              { path: 'windows\\style.json', value: 'windows' },
            ],
          },
        },
        commands: {
          setValue: {
            description: 'Stores one value before the snapshot is written to disk.',
            input: v.object({
              path: v.string(),
              value: v.string(),
            }),
            output: v.undefined(),
            handler: async (input, ctx) => {
              ctx.self.setState((state) => {
                state.value = input.value;
              });

              return undefined;
            },
          },
        },
      });

      registerService(customPathServiceDef);

      await writeOpenServiceStaticFiles(outputDir);

      await expect(
        readFile(
          join(
            outputDir,
            'services',
            'internal-fixture',
            'write-open-service-static-files',
            'nested',
            'value.json'
          ),
          'utf8'
        )
      ).resolves.toBe(JSON.stringify({ value: 'dot' }, null, 2));
      await expect(
        readFile(
          join(
            outputDir,
            'services',
            'internal-fixture',
            'write-open-service-static-files',
            'rooted.json'
          ),
          'utf8'
        )
      ).resolves.toBe(JSON.stringify({ value: 'rooted' }, null, 2));
      await expect(
        readFile(
          join(
            outputDir,
            'services',
            'internal-fixture',
            'write-open-service-static-files',
            'windows',
            'style.json'
          ),
          'utf8'
        )
      ).resolves.toBe(JSON.stringify({ value: 'windows' }, null, 2));
    });

    it('writes non-ASCII-id snapshots under names a decoded fetch can resolve', async () => {
      const outputDir = '/app/dist';

      // Mirrors the real `core/docgen` service: same service id, and the same `staticPath`
      // composition the real definition uses — so the writer must land on the exact
      // `docgenQueryStaticPath` names under the production scoping. Only the extraction is
      // stubbed: loads mutate state only through commands, so the stub load routes through a
      // fixture command that writes one docgen payload.
      registerService(
        defineService({
          id: 'core/docgen',
          description: 'Component documentation keyed by component id.',
          initialState: {
            components: {} as Record<
              string,
              { id: string; name: string; path: string; jsDocTags: Record<string, string[]> }
            >,
          },
          queries: {
            docgen: {
              description:
                'Returns the docgen payload for one component id, or undefined when not loaded.',
              input: v.object({ id: v.string() }),
              output: v.optional(v.unknown()),
              handler: (input, ctx) => ctx.self.state.components[input.id],
              staticPath: (input) => docgenQueryStaticPath(input.id),
              load: async (input, ctx) => {
                await ctx.self.commands.setDocgenFixture({
                  id: input.id,
                  name: 'Fixture',
                  path: './fixture.tsx',
                  jsDocTags: {},
                });
              },
              staticInputs: async () => [{ id: '😀' }, { id: '界'.repeat(30) }],
            },
          },
          commands: {
            setDocgenFixture: {
              description: 'Writes one docgen payload into state without extraction.',
              input: v.object({
                id: v.string(),
                name: v.string(),
                path: v.string(),
                jsDocTags: v.record(v.string(), v.array(v.string())),
              }),
              output: v.undefined(),
              handler: async (input, ctx) => {
                ctx.self.setState((state) => {
                  state.components[input.id] = input;
                });

                return undefined;
              },
            },
          },
        })
      );

      await writeOpenServiceStaticFiles(outputDir);

      const snapshotDir = join(outputDir, 'services', 'core', 'docgen');
      const written = await readdir(snapshotDir);

      expect(new Set(written)).toEqual(
        new Set([docgenQueryStaticPath('😀'), docgenQueryStaticPath('界'.repeat(30))])
      );

      // The names must survive the fetch round-trip: static hosts percent-decode request
      // paths before their filesystem lookup, so a literal `%` on disk would be unreachable.
      for (const name of written) {
        expect(decodeURIComponent(name)).toBe(name);
        expect(name.length).toBeLessThanOrEqual(255);
      }

      await expect(readFile(join(snapshotDir, docgenQueryStaticPath('😀')), 'utf8')).resolves.toBe(
        JSON.stringify(
          {
            components: {
              '😀': { id: '😀', name: 'Fixture', path: './fixture.tsx', jsDocTags: {} },
            },
          },
          null,
          2
        )
      );
    });
  });
});
