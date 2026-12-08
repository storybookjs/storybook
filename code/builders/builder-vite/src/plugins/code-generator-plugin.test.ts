import { afterEach, describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { type Plugin, type ViteDevServer, createServer } from 'vite';

import { VIRTUAL_STORIES_MODULE_ID } from '../index.ts';
import { codeGeneratorPlugin } from './code-generator-plugin.ts';

let server: ViteDevServer | undefined;

async function loadStoriesModule(plugin?: Plugin) {
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false },
    plugins: [
      codeGeneratorPlugin({
        presets: {
          apply: async (key: string) => {
            if (key === 'storyIndexGenerator') {
              return {
                getIndex: async () => ({
                  v: 5,
                  entries: {
                    'button--primary': {
                      id: 'button--primary',
                      title: 'Button',
                      name: 'Primary',
                      importPath: 'virtual:button.stories.js',
                      type: 'story',
                      subtype: 'story',
                    },
                  },
                }),
                onInvalidated: () => {},
              };
            }
          },
        },
      } as unknown as Options),
      {
        name: 'story-file',
        resolveId: (source) =>
          source === 'virtual:button.stories.js' ? '\0virtual:button.stories.js' : undefined,
        load: (id) =>
          id === '\0virtual:button.stories.js' ? 'export const Primary = {};' : undefined,
      },
      plugin,
    ],
  });
  return server.ssrLoadModule(VIRTUAL_STORIES_MODULE_ID);
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('VIRTUAL_STORIES_MODULE_ID', () => {
  it('exports an importFn that loads the story files of the index', async () => {
    const storiesModule = await loadStoriesModule();

    await expect(storiesModule.importFn('virtual:button.stories.js')).resolves.toMatchObject({
      Primary: {},
    });
  });

  it('can be replaced by a plugin that resolves the ID first', async () => {
    const storiesModule = await loadStoriesModule({
      name: 'runtime-stories',
      enforce: 'pre',
      resolveId: {
        order: 'pre',
        handler: (source) =>
          source === VIRTUAL_STORIES_MODULE_ID ? '\0runtime-stories' : undefined,
      },
      load: (id) =>
        id === '\0runtime-stories'
          ? 'export async function importFn(path) { return { fetched: path }; }'
          : undefined,
    });

    await expect(storiesModule.importFn('./runtime.stories.json')).resolves.toEqual({
      fetched: './runtime.stories.json',
    });
  });

  it('can be transformed to wrap the importFn it exports', async () => {
    const wrapper: Plugin = {
      name: 'wrap-stories',
      transform(code, id) {
        if (id !== `\0${VIRTUAL_STORIES_MODULE_ID}`) {
          return undefined;
        }
        return code
          .replace('export async function importFn(', 'async function importDefault(')
          .concat(
            '\nexport const importFn = async (path) => ({ ...(await importDefault(path)), wrapped: true });'
          );
      },
    };

    const storiesModule = await loadStoriesModule(wrapper);

    await expect(storiesModule.importFn('virtual:button.stories.js')).resolves.toMatchObject({
      Primary: {},
      wrapped: true,
    });
  });
});
