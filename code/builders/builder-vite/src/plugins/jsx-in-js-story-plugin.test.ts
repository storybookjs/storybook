import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import type { InlineConfig, Plugin } from 'vite';
import * as vite from 'vite';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { addJsxInJsStoryHint, JSX_IN_JS_STORY_HINT } from './jsx-in-js-story-plugin.ts';

const jsxStory =
  'export default { title: "Button" };\nexport const Primary = { render: () => <button>Hi</button> };\n';
const syntaxErrorStory =
  'export default { title: "Button" };\nexport const Primary = { args: { a: 1 ; } };\n';
const validStory = 'export default { title: "Button" };\nexport const Primary = {};\n';

// Vite 8 bundles with Rolldown and reports a failure as a list of errors, Vite 7 and older with Rollup.
const isVite8 = 'rolldownVersion' in vite;

type TransformWithOxc = (
  code: string,
  id: string,
  options: { lang: 'jsx' }
) => Promise<{ code: string }>;

/** Compiles JSX in a file with the transform of the installed Vite: oxc in Vite 8, esbuild before. */
async function compileJsx(code: string, id: string) {
  const { transformWithOxc } = vite as unknown as { transformWithOxc?: TransformWithOxc };
  const result = transformWithOxc
    ? await transformWithOxc(code, id, { lang: 'jsx' })
    : await vite.transformWithEsbuild(code, id, { loader: 'jsx' });
  return { code: result.code };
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
function bundle(dir: string, { plugins = [], ...config }: InlineConfig = {}) {
  return build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    ...config,
    plugins,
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

/** The error that `storybook build` throws for a failed build, with the hint added when it applies. */
const buildFailure = async (promise: Promise<unknown>) => {
  const error = await failure(promise);
  const original = error.message;
  const added = await addJsxInJsStoryHint(error);
  return { error, original, added };
};

describe('addJsxInJsStoryHint', () => {
  it('adds the hint to the failure of a .js story file with JSX and keeps the original error', async () => {
    const dir = await project('Button.stories.js', jsxStory);
    const { error, original, added } = await buildFailure(bundle(dir));

    expect(added).toBe(true);
    expect(original).not.toContain(JSX_IN_JS_STORY_HINT);
    // Only the hint is added, so the message, location and code frame stay as the bundler wrote them.
    expect(error.message).toBe(`${original}\n${JSX_IN_JS_STORY_HINT}`);
    expect(error.message).toMatch(/Button\.stories\.js/);
    expect(error.message).toMatch(/JSX|Unexpected token/);
  });

  it('keeps the message of a real syntax error without the hint', async () => {
    const dir = await project('Button.stories.js', syntaxErrorStory);
    const { error, original, added } = await buildFailure(bundle(dir));

    expect(added).toBe(false);
    expect(error.message).toBe(original);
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
    const { error, added } = await buildFailure(bundle(dir, { plugins: [unrelated] }));

    expect(added).toBe(false);
    expect(error.message).not.toContain(JSX_IN_JS_STORY_HINT);
  });

  it.each([validStory, jsxStory])(
    'does not add the hint when a transform breaks a story file: %s',
    async (source) => {
      const breaking: Plugin = {
        name: 'test:break',
        enforce: 'pre',
        transform: (_code, id) =>
          id.endsWith('.stories.js') ? { code: 'export const X = ;' } : undefined,
      };
      const dir = await project('Button.stories.js', source);
      const { error, added } = await buildFailure(bundle(dir, { plugins: [breaking] }));

      expect(added).toBe(false);
      expect(error.message).not.toContain(JSX_IN_JS_STORY_HINT);
    }
  );

  it('adds the hint when the transform option compiles .js files but does not enable JSX', async () => {
    const dir = await project('Button.stories.js', jsxStory);
    const { error, original } = await buildFailure(
      bundle(
        dir,
        isVite8
          ? ({ oxc: { include: /\.js$/, exclude: [] } } as InlineConfig)
          : { esbuild: { include: /\.js$/, exclude: [] } }
      )
    );

    // The file reaches the transform of Vite, so its own message stays next to the hint.
    expect(original).toMatch(/JSX/);
    // Rolldown 1.0.0-rc.9 (Vite 8.0.0) reports the error of its built-in transform without a file,
    // so there is nothing to attach the hint to. Later versions and Rollup name the file.
    const { errors = [] } = error as Error & { errors?: { id?: string }[] };
    if (!isVite8 || errors.some((item) => item.id)) {
      expect(error.message).toBe(`${original}\n${JSX_IN_JS_STORY_HINT}`);
    }
  });
});

describe('story files that build', () => {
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
      transform: (code, id) => (id.endsWith('.js') ? compileJsx(code, id) : undefined),
    };

    const dir = await project('Button.stories.js', jsxStory);

    await expect(bundle(dir, { plugins: [jsxPlugin], esbuild: false })).resolves.toBeDefined();
  });

  it.skipIf(isVite8)('builds .js story files that the esbuild option compiles as JSX', async () => {
    const dir = await project('Button.stories.js', jsxStory);

    await expect(
      bundle(dir, { esbuild: { loader: 'jsx', include: /\.js$/, exclude: [] } } as InlineConfig)
    ).resolves.toBeDefined();
  });
});
