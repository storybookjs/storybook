import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { stripVTControlCharacters } from 'node:util';

import { expect, it, onTestFinished, vi } from 'vitest';

import { type JsPackageManager, effects } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { dirname, join } from 'pathe';
import { dedent } from 'ts-dedent';

import { csfFactories } from './csf-factories.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

const jsxFreePreview = 'export default { parameters: { layout: "centered" } };';
const mainConfig = {
  stories: ['../src/**/*.stories.ts'],
  addons: ['my-addon'],
  framework: '@storybook/react-vite',
};

async function migrateProject(previewFiles: Record<string, string>, configFolder = '.storybook') {
  vi.stubEnv('IN_STORYBOOK_SANDBOX', 'false');
  const root = mkdtempSync(join(tmpdir(), 'storybook-csf-factories-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const files = {
    'package.json': JSON.stringify({ name: 'app' }),
    [`${configFolder}/main.ts`]: `export default ${JSON.stringify(mainConfig)};`,
    'src/Button.stories.ts': dedent`
      export default { component: Button };
      export const Primary = { args: { label: 'Button' } };
    `,
    'node_modules/my-addon/package.json': JSON.stringify({
      name: 'my-addon',
      exports: { './preview': './preview.js' },
    }),
    'node_modules/my-addon/preview.js': 'export default {};',
    ...Object.fromEntries(
      Object.entries(previewFiles).map(([file, content]) => [`${configFolder}/${file}`, content])
    ),
  };
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  const configDir = join(root, configFolder);

  await csfFactories.run({
    yes: true,
    mainConfig,
    mainConfigPath: join(configDir, 'main.ts'),
    previewConfigPath: join(configDir, Object.keys(previewFiles)[0]),
    configDir,
    packageManager: {
      primaryPackageJson: {
        packageJson: { name: 'app' },
        operationDir: root,
        packageJsonPath: join(root, 'package.json'),
      },
      writePackageJson: vi.fn(),
    } as unknown as JsPackageManager,
    result: null,
    storybookVersion: '11.0.0',
    storiesPaths: [join(root, 'src/Button.stories.ts')],
  });

  return { root, configDir, files };
}

it('renames a preview.tsx without JSX to preview.ts and syncs the addons into it', async () => {
  const { root, configDir } = await migrateProject({ 'preview.tsx': jsxFreePreview });

  expect(existsSync(join(configDir, 'preview.tsx'))).toBe(false);
  const preview = readFileSync(join(configDir, 'preview.ts'), 'utf-8');
  expect(preview).toContain('definePreview({');
  expect(preview).toMatch(/import \* as myAddon from ['"]my-addon\/preview['"]/);
  expect(readFileSync(join(root, 'src/Button.stories.ts'), 'utf-8')).toContain(
    "import preview from '../.storybook/preview';"
  );
  expect(logger.step).toHaveBeenCalledWith(
    expect.stringContaining('Update any file that names it with its extension')
  );
});

it.each([
  ['an element', 'export default { decorators: [(Story) => <Story />] };'],
  ['a fragment', 'export default { decorators: [(Story) => <>{Story()}</>] };'],
])('keeps the name of a preview.tsx with %s', async (_, source) => {
  const { configDir } = await migrateProject({ 'preview.tsx': source });

  expect(existsSync(join(configDir, 'preview.ts'))).toBe(false);
  expect(readFileSync(join(configDir, 'preview.tsx'), 'utf-8')).toContain('definePreview({');
});

it('keeps the name of a preview.tsx next to a preview.ts', async () => {
  const { configDir } = await migrateProject({
    'preview.tsx': jsxFreePreview,
    'preview.ts': 'export default {};',
  });

  expect(readFileSync(join(configDir, 'preview.ts'), 'utf-8')).toBe('export default {};');
  expect(readFileSync(join(configDir, 'preview.tsx'), 'utf-8')).toContain('definePreview({');
});

it.each(['preview.jsx', 'preview.mts'])('keeps the name of a %s without JSX', async (file) => {
  const { configDir } = await migrateProject({ [file]: jsxFreePreview });

  expect(readFileSync(join(configDir, file), 'utf-8')).toContain('definePreview({');
  expect(existsSync(join(configDir, 'preview.ts'))).toBe(false);
  expect(existsSync(join(configDir, 'preview.js'))).toBe(false);
});

it('keeps the name of a React Native preview.tsx, which the imports map names', async () => {
  const { configDir } = await migrateProject({ 'preview.tsx': jsxFreePreview }, '.rnstorybook');

  expect(existsSync(join(configDir, 'preview.ts'))).toBe(false);
  expect(readFileSync(join(configDir, 'preview.tsx'), 'utf-8')).toContain('definePreview({');
});

it('stages the rename in a dry run as a created and a deleted file', async () => {
  effects.setDryRun(true);
  onTestFinished(() => effects.setDryRun(false));

  const { root, configDir, files } = await migrateProject({ 'preview.tsx': jsxFreePreview });

  for (const [file, content] of Object.entries(files)) {
    expect(readFileSync(join(root, file), 'utf-8')).toBe(content);
  }
  expect(existsSync(join(configDir, 'preview.ts'))).toBe(false);
  expect(effects.describeDryRunChanges().map((line) => stripVTControlCharacters(line))).toEqual([
    expect.stringMatching(/^update .*\/\.storybook\/main\.ts$/),
    expect.stringMatching(/^create .*\/\.storybook\/preview\.ts$/),
    expect.stringMatching(/^delete .*\/\.storybook\/preview\.tsx$/),
    expect.stringMatching(/^update .*\/src\/Button\.stories\.ts$/),
  ]);
  expect(await effects.readFile(join(configDir, 'preview.ts'))).toMatch(
    /import \* as myAddon from ['"]my-addon\/preview['"]/
  );
});
