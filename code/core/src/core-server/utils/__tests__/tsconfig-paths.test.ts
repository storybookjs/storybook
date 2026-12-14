import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as TsconfigPaths from 'tsconfig-paths';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { normalizeStoriesEntry } from 'storybook/internal/common';

import { csfIndexer } from '../../presets/common-preset.ts';
import type { StoryIndexGeneratorOptions } from '../StoryIndexGenerator.ts';
import { StoryIndexGenerator } from '../StoryIndexGenerator.ts';

vi.mock('storybook/internal/node-logger');

vi.mock('tsconfig-paths', { spy: true });

const options: Omit<StoryIndexGeneratorOptions, 'configDir' | 'workingDir'> = {
  indexers: [csfIndexer],
  docs: { defaultName: 'docs' },
};

describe('StoryIndexGenerator with tsconfig paths', () => {
  const dirs: string[] = [];
  afterEach(() => {
    dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
  });

  const aliasTo = (folder: string) =>
    JSON.stringify({ compilerOptions: { paths: { '#ui/*': [`./src/${folder}/*`] } } });

  // Real files: the module resolver is native code, which a mocked node:fs cannot reach
  const givenProject = (tsconfig: string) => {
    // Component paths come from a module resolver, which follows the symlink macOS puts its
    // temp directory behind.
    const dir = mkdtempSync(join(realpathSync(tmpdir()), 'story-index-'));
    dirs.push(dir);
    for (const folder of ['first', 'second']) {
      mkdirSync(join(dir, 'src', folder), { recursive: true });
      for (const component of ['Button', 'Link']) {
        writeFileSync(
          join(dir, 'src', folder, `${component}.js`),
          `export const ${component} = () => null;`
        );
      }
    }
    for (const component of ['Button', 'Link']) {
      writeFileSync(
        join(dir, 'src', `${component}.stories.js`),
        `import { ${component} } from '#ui/${component}';\nexport default { component: ${component} };\nexport const Primary = {};\nexport const Secondary = {};`
      );
    }
    const setTsconfig = (content: string) => writeFileSync(join(dir, 'tsconfig.json'), content);
    setTsconfig(tsconfig);

    const projectOptions = { ...options, configDir: dir, workingDir: dir };
    const generator = new StoryIndexGenerator(
      [normalizeStoriesEntry('./src/*.stories.js', projectOptions)],
      projectOptions
    );
    return { generator, setTsconfig };
  };

  const componentPaths = async (generator: StoryIndexGenerator) =>
    Object.fromEntries(
      Object.values((await generator.getIndex()).entries).map((entry) => [
        entry.id,
        entry.type === 'story' ? entry.componentPath : undefined,
      ])
    );

  it('resolves the component of every story through the paths', async () => {
    const { generator } = givenProject(aliasTo('first'));
    await generator.initialize();

    expect(await componentPaths(generator)).toEqual({
      'button--primary': './src/first/Button.js',
      'button--secondary': './src/first/Button.js',
      'link--primary': './src/first/Link.js',
      'link--secondary': './src/first/Link.js',
    });
  });

  it('applies a changed tsconfig to the stories files indexed after the change', async () => {
    const { generator, setTsconfig } = givenProject(aliasTo('first'));
    await generator.initialize();
    await generator.getIndex();

    setTsconfig(aliasTo('second'));
    generator.invalidate('./src/Button.stories.js', false);

    expect(await componentPaths(generator)).toEqual({
      'button--primary': './src/second/Button.js',
      'button--secondary': './src/second/Button.js',
      'link--primary': './src/first/Link.js',
      'link--secondary': './src/first/Link.js',
    });
  });

  it('reads the tsconfig once per build that indexes stories files', async () => {
    const { generator } = givenProject(aliasTo('first'));

    await generator.initialize();
    await generator.getIndex();
    expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(1);

    generator.invalidate('./src/Button.stories.js', false);
    await generator.getIndex();
    expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(2);

    generator.invalidate('./src/Button.stories.js', true);
    await generator.getIndex();
    expect(TsconfigPaths.loadConfig).toHaveBeenCalledTimes(2);
  });

  it('resolves the component of a stories file once for all its stories', async () => {
    const { generator } = givenProject(aliasTo('first'));
    const resolveComponentPath = vi.spyOn(generator, 'resolveComponentPath');

    await generator.initialize();
    await generator.getIndex();

    // The stories files are indexed concurrently, in no fixed order
    const resolved = resolveComponentPath.mock.calls.map(([rawComponentPath]) => rawComponentPath);
    expect(resolved.sort()).toEqual(['#ui/Button', '#ui/Link']);
  });

  it('fails to index each stories file when the tsconfig is malformed', async () => {
    const { generator } = givenProject('{ "compilerOptions": {');
    await generator.initialize();

    await expect(generator.getIndex()).rejects.toMatchObject({
      indexingErrors: ['Button', 'Link'].map((component) => ({
        importPaths: [expect.stringMatching(new RegExp(`${component}\\.stories\\.js$`))],
        message: expect.stringContaining('malformed JSON5'),
      })),
    });
  });
});
