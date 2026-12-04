import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { InlineConfig, Plugin } from 'vite';
import * as vite from 'vite';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { JSX_IN_JS_STORY_HINT, jsxInJsStoryPlugin } from './jsx-in-js-story-plugin.ts';

const jsxStory =
  'export default { title: "Button" };\nexport const Primary = { render: () => <button>Hi</button> };\n';
const syntaxErrorStory =
  'export default { title: "Button" };\nexport const Primary = { args: { a: 1 ; } };\n';
const validStory = 'export default { title: "Button" };\nexport const Primary = {};\n';

// Vite 8 bundles with Rolldown and reports the failure as a list of errors, Vite 7 and older with Rollup.
const isVite8 = 'rolldownVersion' in vite;

/** Compiles JSX in a file with the transform of the installed Vite: oxc in Vite 8, esbuild before. */
function compileJsx(code: string, id: string) {
  const transforms = vite as unknown as Record<
    string,
    (code: string, id: string, options: object) => Promise<unknown>
  >;
  return isVite8
    ? transforms.transformWithOxc(code, id, { lang: 'jsx' })
    : transforms.transformWithEsbuild(code, id, { loader: 'jsx' });
}

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'jsx-in-js-story-'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

let count = 0;

/** Writes a project with one story file, which is the entry of the build. */
async function project(storyFile: string, code: string) {
  const dir = join(root, String(count++));
  await mkdir(dir);
  await writeFile(join(dir, storyFile), code);
  await writeFile(join(dir, 'entry.js'), `import './${storyFile}';\n`);
  return dir;
}

/** Runs the real `build()` of Vite on a project, without writing the result. */
function bundle(dir: string, { plugins = [], ...config }: InlineConfig = {}, withPlugin = true) {
  return build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    ...config,
    plugins: withPlugin ? [jsxInJsStoryPlugin(), ...plugins] : plugins,
    build: {
      write: false,
      lib: { entry: join(dir, 'entry.js'), formats: ['es'] },
      // The temporary projects have no react, the automatic JSX runtime is not resolved.
      rollupOptions: { external: [/^react\//] },
    },
  });
}

const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error('Expected the build to fail');
};

describe('jsxInJsStoryPlugin', () => {
  it('adds the hint to the failure of a .js story file with JSX and keeps the original error', async () => {
    const dir = await project('Button.stories.js', jsxStory);
    const original = await failure(bundle(dir, {}, false));
    const error = await failure(bundle(dir));

    expect(original.message).not.toContain(JSX_IN_JS_STORY_HINT);
    expect(error.message).toContain(JSX_IN_JS_STORY_HINT);
    if (isVite8) {
      // Rolldown builds the message from its own errors, so the hint is an added error after the original.
      expect(error.message).toContain('Unexpected JSX expression');
      expect(error.message).toContain('Build failed with 2 errors');
    } else {
      // Only the hint is added, so the message, location and code frame stay as the bundler wrote them.
      expect(error.message.replace(`\n${JSX_IN_JS_STORY_HINT}`, '')).toBe(original.message);
      expect(error).toMatchObject({ code: 'PARSE_ERROR', loc: { line: 2 } });
    }
  });

  it('keeps the message of a real syntax error without the hint', async () => {
    const dir = await project('Button.stories.js', syntaxErrorStory);
    const original = await failure(bundle(dir, {}, false));
    const error = await failure(bundle(dir));

    expect(error.message).toBe(original.message);
    expect(error.message).not.toContain(JSX_IN_JS_STORY_HINT);
  });

  it('does not touch failures that are not syntax errors', async () => {
    const unrelated: Plugin = {
      name: 'test:fail',
      transform: (_code, id) => {
        if (id.endsWith('.stories.js')) {
          throw new Error('something else failed');
        }
      },
    };
    const dir = await project('Button.stories.js', jsxStory);
    const error = await failure(bundle(dir, { plugins: [unrelated] }));

    expect(error.message).not.toContain(JSX_IN_JS_STORY_HINT);
  });

  it('builds valid .js story files', async () => {
    await expect(bundle(await project('Button.stories.js', validStory))).resolves.toBeDefined();
  });

  it('builds .jsx story files', async () => {
    await expect(bundle(await project('Button.stories.jsx', jsxStory))).resolves.toBeDefined();
  });

  it('builds .js story files that a plugin of the project compiles', async () => {
    const jsxPlugin: Plugin = {
      name: 'test:jsx-in-js',
      enforce: 'pre',
      transform: (code, id) => (id.endsWith('.js') ? compileJsx(code, id) : undefined) as never,
    };

    const dir = await project('Button.stories.js', jsxStory);

    await expect(bundle(dir, { plugins: [jsxPlugin], esbuild: false })).resolves.toBeDefined();
  });

  it.skipIf(isVite8)('builds .js story files that the esbuild option compiles as JSX', async () => {
    const dir = await project('Button.stories.js', jsxStory);

    await expect(
      bundle(dir, { esbuild: { loader: 'jsx', include: /\.js$/, exclude: [] } })
    ).resolves.toBeDefined();
  });

  it('adds the hint when the transform option includes .js files but does not enable JSX', async () => {
    const dir = await project('Button.stories.js', jsxStory);
    const error = await failure(
      bundle(
        dir,
        isVite8
          ? ({ oxc: { include: /\.js$/ } } as InlineConfig)
          : { esbuild: { include: /\.js$/ } }
      )
    );

    expect(error.message).toContain(JSX_IN_JS_STORY_HINT);
  });
});
