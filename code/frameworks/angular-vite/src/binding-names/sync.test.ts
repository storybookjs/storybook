import { Channel } from 'storybook/internal/channels';
import {
  ANGULAR_ARGS_DECLARATION_HEADER,
  ANGULAR_ARGS_DECLARATION_REFERENCE,
} from 'storybook/internal/common';
import {
  DOCS_RENDERED,
  STORY_INDEX_INVALIDATED,
  STORY_RENDERED,
} from 'storybook/internal/core-events';
import { getService } from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenPayload, IndexEntry, StoryIndex } from 'storybook/internal/types';

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { vol } from 'memfs';

import type { AngularBindingNamesDeclaration } from '../docgen/build-docgen.ts';
import { syncBindingNamesFile } from './sync.ts';

vi.mock('node:fs', { spy: true });
vi.mock('storybook/internal/core-server', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const WORKING_DIR = resolve('/work');
const CONFIG_DIR = resolve('/work/.storybook');
const FILE = resolve(CONFIG_DIR, 'angular-args.generated.d.ts');
const PREVIEW = resolve(CONFIG_DIR, 'preview.ts');

let docgenService: unknown;

beforeEach(async () => {
  docgenService = undefined;
  vi.mocked(getService).mockImplementation(() => docgenService as never);
  vol.reset();
  vol.mkdirSync(CONFIG_DIR, { recursive: true });
  const memfs = (await vi.importActual<typeof import('memfs')>('memfs')).fs;
  vi.mocked(existsSync).mockImplementation(memfs.existsSync as typeof existsSync);
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
  vi.mocked(writeFileSync).mockImplementation(memfs.writeFileSync as typeof writeFileSync);
  vi.mocked(renameSync).mockImplementation(memfs.renameSync as typeof renameSync);
  vi.mocked(rmSync).mockImplementation(memfs.rmSync as typeof rmSync);
  vi.mocked(logger.debug).mockImplementation(() => {});
  vi.mocked(logger.info).mockImplementation(() => {});
  vi.mocked(logger.warn).mockImplementation(() => {});
});

const declaration = (
  className: string,
  names: Record<string, string>
): AngularBindingNamesDeclaration => ({
  module: `./src/app/${className}.ts`,
  exportName: className,
  className,
  typeParameters: [],
  names,
});

const payload = (id: string, fields: Record<string, unknown> = {}): DocgenPayload => ({
  id,
  name: id,
  path: `./src/app/${id}.stories.ts`,
  jsDocTags: {},
  ...fields,
});

const button = payload('button', {
  angularBindingNames: declaration('ButtonComponent', { backgroundColor: 'background-color' }),
});
const select = payload('select', {
  angularBindingNames: declaration('SelectComponent', { options: 'select-options' }),
});

const indexOf = (...componentIds: string[]): StoryIndex => ({
  v: 5,
  entries: Object.fromEntries(
    componentIds.map((id): [string, IndexEntry] => [
      `${id}--default`,
      {
        id: `${id}--default`,
        name: 'Default',
        title: id,
        type: 'story',
        subtype: 'story',
        importPath: `./src/app/${id}.stories.ts`,
      },
    ])
  ),
});

const createDocgen = (extract: (id: string) => Promise<DocgenPayload | undefined>) => {
  const components: Record<string, DocgenPayload> = {};
  const subscribers = new Set<(state: { data: Record<string, DocgenPayload> }) => void>();
  const publish = () => subscribers.forEach((notify) => notify({ data: { ...components } }));
  let inFlight = 0;
  let mostInFlight = 0;

  const docgen = {
    store: (stored: DocgenPayload) => {
      components[stored.id] = stored;
      publish();
    },
    remove: (id: string) => {
      delete components[id];
      publish();
    },
    mostInFlight: () => mostInFlight,
    extractDocgen: vi.fn(async ({ id }: { id: string }) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      try {
        const extracted = await extract(id);
        if (extracted) {
          docgen.store(extracted);
        }
        return extracted;
      } finally {
        inFlight -= 1;
      }
    }),
  };

  docgenService = {
    queries: {
      docgen: {
        get: ({ id }: { id: string }) =>
          components[id]?.detail === 'basic' ? undefined : components[id],
      },
      docgenForAllComponents: {
        subscribe: (
          _input: unknown,
          notify: (state: { data: Record<string, DocgenPayload> }) => void
        ) => {
          subscribers.add(notify);
          notify({ data: { ...components } });
          return () => subscribers.delete(notify);
        },
      },
    },
    commands: { extractDocgen: docgen.extractDocgen },
  };

  return docgen;
};

const extractedFrom =
  (...payloads: DocgenPayload[]) =>
  async (id: string) =>
    payloads.find((candidate) => candidate.id === id);

const start = (getIndex: () => Promise<StoryIndex>) => {
  const channel = new Channel({});
  void syncBindingNamesFile({
    configDir: CONFIG_DIR,
    workingDir: WORKING_DIR,
    channel,
    getIndex,
  });
  return channel;
};

const settled = () => new Promise((done) => setTimeout(done, 0));
const fileText = () => (vol.existsSync(FILE) ? String(vol.readFileSync(FILE, 'utf8')) : undefined);

describe('syncBindingNamesFile', () => {
  it('extracts and writes nothing before the preview has rendered', async () => {
    const docgen = createDocgen(extractedFrom(button));
    const getIndex = vi.fn(async () => indexOf('button'));

    start(getIndex);
    await settled();

    expect(getIndex).not.toHaveBeenCalled();
    expect(docgen.extractDocgen).not.toHaveBeenCalled();
    expect(fileText()).toBeUndefined();
  });

  it.each([STORY_RENDERED, DOCS_RENDERED])(
    'declares every indexed component after the first %s',
    async (event) => {
      createDocgen(extractedFrom(button, select));

      start(async () => indexOf('button', 'select')).emit(event);
      await settled();

      expect(fileText()).toMatchInlineSnapshot(`
        "/* eslint-disable */
        // Generated by Storybook. Do not edit: \`storybook dev\` rewrites this file.
        // It gives story \`args\` the names that aliased inputs and outputs bind under.
        // Commit it, so that type checking works without a running Storybook.
        import type { AngularBindingNames } from '@storybook/angular-vite';

        declare module '../src/app/ButtonComponent' {
          interface ButtonComponent {
            readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
              backgroundColor: 'background-color';
            }>;
          }
        }

        declare module '../src/app/SelectComponent' {
          interface SelectComponent {
            readonly '~storybook/angular:bindingNames'?: AngularBindingNames<{
              options: 'select-options';
            }>;
          }
        }
        "
      `);
      expect(Object.keys(vol.toJSON(CONFIG_DIR))).toEqual([FILE]);
    }
  );

  it('extracts one component at a time, and leaves the file alone until all are done', async () => {
    const earlier = `${ANGULAR_ARGS_DECLARATION_HEADER}\n// from an earlier session\n`;
    vol.writeFileSync(FILE, earlier);
    const pending = new Map<string, (extracted: DocgenPayload) => void>();
    const docgen = createDocgen(
      (id) => new Promise<DocgenPayload>((finish) => pending.set(id, finish))
    );

    start(async () => indexOf('button', 'select')).emit(STORY_RENDERED);
    await settled();
    expect([...pending.keys()]).toEqual(['button']);

    pending.get('button')?.(button);
    await settled();
    expect([...pending.keys()]).toEqual(['button', 'select']);
    expect(fileText()).toBe(earlier);

    pending.get('select')?.(select);
    await settled();
    expect(docgen.mostInFlight()).toBe(1);
    expect(fileText()).toContain('interface ButtonComponent');
    expect(fileText()).toContain('interface SelectComponent');
  });

  it('extracts only what is not stored at full detail', async () => {
    const docgen = createDocgen(extractedFrom(button, select));
    docgen.store(button);
    docgen.store({ ...select, detail: 'basic', angularBindingNames: undefined });

    start(async () => indexOf('button', 'select')).emit(STORY_RENDERED);
    await settled();

    expect(docgen.extractDocgen.mock.calls).toEqual([[{ id: 'select' }]]);
    expect(fileText()).toContain('interface SelectComponent');
  });

  it('goes on to the next component when an extraction fails', async () => {
    createDocgen(async (id) => {
      if (id === 'button') {
        throw new Error('the analyzer threw');
      }
      return select;
    });

    start(async () => indexOf('button', 'select')).emit(STORY_RENDERED);
    await settled();

    expect(fileText()).toContain('interface SelectComponent');
    expect(fileText()).not.toContain('interface ButtonComponent');
  });

  it('extracts a component the index gains during the first round, before it writes', async () => {
    const pending = new Map<string, (extracted: DocgenPayload) => void>();
    createDocgen((id) => new Promise<DocgenPayload>((finish) => pending.set(id, finish)));
    let index = indexOf('button');

    const channel = start(async () => index);
    channel.emit(STORY_RENDERED);
    await settled();
    index = indexOf('button', 'select');
    channel.emit(STORY_INDEX_INVALIDATED);
    pending.get('button')?.(button);
    await settled();

    expect(fileText()).toBeUndefined();
    pending.get('select')?.(select);
    await settled();
    expect(fileText()).toContain('interface SelectComponent');
  });

  it('starts once the index can be read, when it could not be read at first', async () => {
    createDocgen(extractedFrom(button));
    let isParsed = false;

    // Thrown, not returned as a rejected promise: the package's test setup loads zone.js, whose
    // promise never settles an async function that returns it.
    const channel = start(async () => {
      if (!isParsed) {
        throw new Error('a story does not parse');
      }
      return indexOf('button');
    });
    channel.emit(STORY_RENDERED);
    await settled();
    expect(fileText()).toBeUndefined();

    isParsed = true;
    channel.emit(STORY_INDEX_INVALIDATED);
    await settled();
    expect(fileText()).toContain('interface ButtonComponent');
  });

  it('does not touch a file that declares the same, however it is formatted', async () => {
    createDocgen(extractedFrom(button));
    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();
    const formatted = String(fileText()).replaceAll("'", '"').replaceAll('\n', '\r\n');
    vol.writeFileSync(FILE, formatted);
    vi.mocked(writeFileSync).mockClear();

    createDocgen(extractedFrom(button));
    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();

    expect(writeFileSync).not.toHaveBeenCalled();
    expect(fileText()).toBe(formatted);
  });

  it('rewrites a file whose module path differs only in a space', async () => {
    const at = (module: string) =>
      payload('button', {
        angularBindingNames: { ...declaration('ButtonComponent', { label: 'text' }), module },
      });
    createDocgen(extractedFrom(at('./src/my app/button.ts')));
    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();

    createDocgen(extractedFrom(at('./src/myapp/button.ts')));
    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();

    expect(fileText()).toContain("declare module '../src/myapp/button'");
  });

  it('follows the stored payloads once every component was extracted', async () => {
    const docgen = createDocgen(extractedFrom(button, select));
    start(async () => indexOf('button', 'select')).emit(STORY_RENDERED);
    await settled();

    docgen.store(
      payload('button', {
        angularBindingNames: declaration('ButtonComponent', { backgroundColor: 'bg' }),
      })
    );
    docgen.remove('select');

    expect(fileText()).toContain("backgroundColor: 'bg';");
    expect(fileText()).not.toContain('SelectComponent');
    expect(Object.keys(vol.toJSON(CONFIG_DIR))).toEqual([FILE]);
  });

  it('keeps the block of a component whose extraction starts to fail', async () => {
    const docgen = createDocgen(extractedFrom(button, select));
    start(async () => indexOf('button', 'select')).emit(STORY_RENDERED);
    await settled();
    const before = fileText();

    docgen.store(payload('button', { error: { name: 'Error', message: 'the analyzer threw' } }));

    expect(fileText()).toBe(before);
  });

  it('creates no file for a project that declares nothing', async () => {
    createDocgen(extractedFrom(payload('button')));

    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();

    expect(vol.toJSON(CONFIG_DIR)).toEqual({ [CONFIG_DIR]: null });
  });

  it('empties a file whose last declaration is gone', async () => {
    vol.writeFileSync(FILE, `${ANGULAR_ARGS_DECLARATION_HEADER}\n// from an earlier session\n`);
    createDocgen(extractedFrom(payload('button')));

    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();

    expect(fileText()).toBe(ANGULAR_ARGS_DECLARATION_HEADER);
  });

  it('removes its temp file and reports when the file cannot be replaced', async () => {
    const docgen = createDocgen(extractedFrom(button));
    vi.mocked(renameSync).mockImplementation(() => {
      throw new Error('EACCES');
    });

    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();
    docgen.store(payload('other'));

    expect(vol.toJSON(CONFIG_DIR)).toEqual({ [CONFIG_DIR]: null });
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('EACCES'));
  });

  describe('a file that the preview references', () => {
    it('is created with the header alone when it is missing at start', async () => {
      vol.writeFileSync(PREVIEW, `${ANGULAR_ARGS_DECLARATION_REFERENCE}\nexport default {};\n`);
      createDocgen(extractedFrom(button));

      start(async () => indexOf('button'));

      expect(fileText()).toBe(ANGULAR_ARGS_DECLARATION_HEADER);
    });

    it('is left as it is when it exists', async () => {
      vol.writeFileSync(PREVIEW, `${ANGULAR_ARGS_DECLARATION_REFERENCE}\nexport default {};\n`);
      vol.writeFileSync(FILE, 'from an earlier session');
      createDocgen(extractedFrom(button));

      start(async () => indexOf('button'));

      expect(fileText()).toBe('from an earlier session');
    });

    it('is created again without a word about wiring, when it is deleted while the server runs', async () => {
      vol.writeFileSync(PREVIEW, `${ANGULAR_ARGS_DECLARATION_REFERENCE}\nexport default {};\n`);
      createDocgen(extractedFrom(button));

      const channel = start(async () => indexOf('button'));
      vol.unlinkSync(FILE);
      channel.emit(STORY_RENDERED);
      await settled();

      expect(fileText()).toContain('interface ButtonComponent');
      expect(logger.info).not.toHaveBeenCalled();
    });

    it('is written again when it is deleted after the server wrote it', async () => {
      vol.writeFileSync(PREVIEW, `${ANGULAR_ARGS_DECLARATION_REFERENCE}\nexport default {};\n`);
      const docgen = createDocgen(extractedFrom(button));
      start(async () => indexOf('button')).emit(STORY_RENDERED);
      await settled();

      vol.unlinkSync(FILE);
      docgen.store(payload('other'));

      expect(fileText()).toContain('interface ButtonComponent');
    });
  });

  it('names the automigration once, when it creates a file the preview does not reference', async () => {
    vol.writeFileSync(PREVIEW, `export default {};\n`);
    const docgen = createDocgen(extractedFrom(button));

    start(async () => indexOf('button')).emit(STORY_RENDERED);
    await settled();
    docgen.store(select);

    expect(fileText()).toContain('interface SelectComponent');
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^Storybook wrote \.storybook\/angular-args\.generated\.d\.ts,.* npx storybook automigrate angular-vite-args-declaration$/
      )
    );
  });

  it('creates no file at start for a preview that does not reference it', async () => {
    vol.writeFileSync(PREVIEW, `export default {};\n`);
    createDocgen(extractedFrom(button));

    start(async () => indexOf('button'));

    expect(fileText()).toBeUndefined();
  });
});
