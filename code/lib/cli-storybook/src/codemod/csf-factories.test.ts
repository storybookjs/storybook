import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { syncStorybookAddons } from 'storybook/internal/common';
import type { JsPackageManager } from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';

// eslint-disable-next-line depend/ban-dependencies
import { globby } from 'globby';
import { fs, vol } from 'memfs';
import { dedent } from 'ts-dedent';

import { runCodemod } from '../automigrate/codemod.ts';
import { SANDBOX_STORIES_GLOB, csfFactories, storyToCsf4 } from './csf-factories.ts';

vi.mock('globby', { spy: true });
vi.mock('node:fs', { spy: true });
vi.mock('../automigrate/codemod.ts', { spy: true });
vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const options = { previewConfigPath: '#.storybook/preview', useSubPathImports: true };
const path = 'Button.stories.tsx';

it('lifts a CSF 2 story to CSF 3 before writing the factory', async () => {
  const output = await storyToCsf4(
    {
      path,
      source: dedent`
        export default { component: Button };
        const Template = (args) => <Button {...args} />;
        export const Primary = Template.bind({});
        Primary.args = { label: 'Button' };
      `,
    },
    options
  );

  expect(output).toContain('export const Primary = meta.story({');
  expect(output).not.toContain('Template.bind');
});

it.each([
  [
    'a CSF 3 meta',
    dedent`
      import type { ComponentMeta, StoryObj } from '@storybook/react';
      import { Button, type ButtonType } from './Button';
      const meta: ComponentMeta<ButtonType> = { component: Button };
      export default meta;
      export const Primary: StoryObj = { args: { label: 'Button' } };
    `,
  ],
  [
    'a CSF 3 story',
    dedent`
      import type { ComponentStoryObj } from '@storybook/react';
      import { Button, type ButtonType } from './Button';
      export default { component: Button };
      export const Primary: ComponentStoryObj<ButtonType> = { args: { label: 'Button' } };
    `,
  ],
  [
    'CSF 2 stories',
    dedent`
      import type { ComponentMeta, ComponentStory } from '@storybook/react';
      import { Button, type ButtonType } from './Button';
      export default { component: Button } as ComponentMeta<ButtonType>;
      const Template: ComponentStory<ButtonType> = (args) => <Button {...args} />;
      export const Primary: ComponentStory<ButtonType> = Template.bind({});
      Primary.args = { label: 'Button' };
    `,
  ],
])('does not treat the component type of %s as args', async (_, source) => {
  const output = await storyToCsf4({ path, source }, options);

  expect(output).toContain('const meta = preview.meta({ component: Button });');
  expect(output).not.toContain('.type<');
  expect(output).not.toContain('@storybook/react');
});

it('keeps an aliased Storybook type that a helper still uses', async () => {
  const output = await storyToCsf4(
    {
      path,
      source: dedent`
        import type { ComponentStoryObj as LegacyStory } from '@storybook/react';
        import { Button } from './Button';
        export default { component: Button };
        const helper: LegacyStory<typeof Button> = { args: { label: 'Button' } };
        export const Primary = { args: helper.args };
      `,
    },
    options
  );

  expect(output).toContain('ComponentStoryObj as LegacyStory');
});

it('leaves a file untouched when the factory skips it', async () => {
  const source = dedent`
    import type { StoryFn } from '@storybook/react';
    import { Button } from './Button';
    export default { component: Button };
    const Template: StoryFn = (args) => <Button {...args} />;
    export const Primary: StoryFn = Template.bind({});
    Primary.args = { label: 'Button' };
    export const Secondary = function (args) {
      return <Button {...args} />;
    };
  `;

  await expect(storyToCsf4({ path, source }, options)).resolves.toBe(source);
});

it('keeps the annotations of a story behind the bindings they read', async () => {
  const output = await storyToCsf4(
    {
      path,
      source: dedent`
        export default { component: Button };
        export const Primary = (args) => <Button {...args} />;
        const label = 'Button';
        Primary.args = { label };
      `,
    },
    options
  );

  expect(output.indexOf("const label = 'Button'")).toBeGreaterThan(-1);
  expect(output.indexOf('{ label }')).toBeGreaterThan(output.indexOf("const label = 'Button'"));
});

it('keeps a render function that overrides the render of the meta', async () => {
  const output = await storyToCsf4(
    {
      path,
      source: dedent`
        export default {
          component: Button,
          render: (args) => <div><Button {...args} /></div>,
        };
        export const Unwrapped = (args) => <Button {...args} />;
      `,
    },
    options
  );

  expect(output).toContain('export const Unwrapped = meta.story(');
  expect(output).not.toContain('export const Unwrapped = meta.story()');
});

it('still writes the factory of a story csf-2-to-3 refuses', async () => {
  const output = await storyToCsf4(
    {
      path,
      source: dedent`
        import * as SB from '@storybook/react-vite';
        export default { component: Button };
        export const Primary: SB.StoryObj = { args: { label: 'Button' } };
      `,
    },
    options
  );

  expect(output).toContain('export const Primary = meta.story({');
});

it.each([
  'stories/Button.stories.ts',
  'stories/header.stories.js',
  'src/stories/Page.stories.tsx',
  'src/stories/Button.stories.svelte',
])('matches the starter story %s in a sandbox', (file) => {
  expect(posix.matchesGlob(file, SANDBOX_STORIES_GLOB)).toBe(true);
});

it.each([
  'src/stories/frameworks/angular/signal/button.stories.ts',
  'stories/renderers/react/Button.stories.tsx',
  'src/app/button.stories.ts',
  'src/Button.stories.ts',
])('does not match %s in a sandbox', (file) => {
  expect(posix.matchesGlob(file, SANDBOX_STORIES_GLOB)).toBe(false);
});

const projectDir = resolve('/project');
const starterStory = resolve(projectDir, '.storybook/stories/Button.stories.tsx');
const sources = new Map<string, string>();
const written = new Map<string, string>();

function addSource(file: string, source: string) {
  sources.set(file, source);
  vol.mkdirSync(dirname(file), { recursive: true });
  vol.writeFileSync(file, source);
}

beforeEach(() => {
  vi.stubEnv('IN_STORYBOOK_SANDBOX', 'false');
  sources.clear();
  written.clear();
  vol.reset();
  vol.fromJSON({ [resolve(projectDir, 'package.json')]: '{}' });
  vi.mocked(existsSync).mockImplementation(fs.existsSync as typeof existsSync);
  vi.mocked(readFileSync).mockImplementation(fs.readFileSync as unknown as typeof readFileSync);
  vi.spyOn(realpathSync, 'native').mockImplementation(
    fs.realpathSync.native as unknown as typeof realpathSync.native
  );
  vi.mocked(syncStorybookAddons).mockResolvedValue(undefined);
  vi.mocked(runCodemod).mockImplementation(async (globOrFiles = [], transform) => {
    const files = [globOrFiles].flat();
    for (const file of files) {
      const source = sources.get(file);
      if (source !== undefined) {
        written.set(file, await transform({ path: file, source }));
      }
    }
    return { files, errorCount: 0 };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(existsSync).mockReset();
  vi.mocked(readFileSync).mockReset();
  vi.mocked(realpathSync.native).mockRestore();
});

async function migrateProject(
  configFolder: string,
  {
    storyFiles = ['stories/Button.stories.tsx'],
    glob,
    dryRun = false,
  }: { storyFiles?: string[]; glob?: string; dryRun?: boolean } = {}
) {
  const configDir = resolve(projectDir, configFolder);
  const paths = {
    main: resolve(configDir, 'main.ts'),
    preview: resolve(configDir, 'preview.tsx'),
    story: resolve(configDir, 'stories/Button.stories.tsx'),
  };
  addSource(
    paths.main,
    dedent`
      const main = { stories: ['./stories/**/*.stories.?(ts|tsx|js|jsx)'] };
      export default main;
    `
  );
  addSource(
    paths.preview,
    dedent`
      const preview = {};
      export default preview;
    `
  );
  addSource(
    paths.story,
    dedent`
      import { Button } from './Button';
      const meta = { component: Button };
      export default meta;
      export const Primary = { args: { title: 'Button' } };
    `
  );

  const writePackageJson = vi.fn();
  await csfFactories.run({
    dryRun,
    configDir,
    mainConfigPath: paths.main,
    previewConfigPath: paths.preview,
    mainConfig: { stories: ['./stories/**/*.stories.?(ts|tsx|js|jsx)'] },
    storiesPaths: storyFiles.map((file) => resolve(configDir, file)),
    packageManager: {
      primaryPackageJson: {
        packageJson: {},
        operationDir: projectDir,
        packageJsonPath: resolve(projectDir, 'package.json'),
      },
      writePackageJson,
    } as unknown as JsPackageManager,
    result: null,
    storybookVersion: '11.0.0',
    yes: true,
    glob,
  });

  return { paths, written, writePackageJson };
}

describe('a .rnstorybook config without a framework', () => {
  it('migrates the story files of the main config without its MDX files', async () => {
    const { paths, written } = await migrateProject('.rnstorybook', {
      storyFiles: ['stories/Button.stories.tsx', 'Introduction.mdx'],
    });

    expect(vi.mocked(runCodemod).mock.calls[0][0]).toEqual([paths.story]);
    expect(written.get(paths.story)).toContain("import preview from '#.storybook/preview';");
  });

  it('imports the factories from @storybook/react-native', async () => {
    const { paths, written } = await migrateProject('.rnstorybook');

    expect(written.get(paths.main)).toMatch(
      /import { defineMain } from ['"]@storybook\/react-native\/node['"]/
    );
    expect(written.get(paths.preview)).toMatch(
      /import { definePreview } from ['"]@storybook\/react-native['"]/
    );
  });
});

describe('a main config that names stories outside the package of its config', () => {
  const appDir = resolve('/repo/apps/app');
  const appPackageJson = resolve(appDir, 'package.json');
  const uiPackageJson = resolve('/repo/packages/ui/package.json');
  const appStory = resolve(appDir, 'src/Text.stories.tsx');
  const uiStory = resolve('/repo/packages/ui/src/Label.stories.tsx');
  const looseStory = resolve('/repo/shared/Card.stories.tsx');
  const csf3Story = dedent`
    import { Label } from './Label';
    export default { component: Label };
    export const Primary = { args: { text: 'Label' } };
  `;
  const packageJsons = {
    [appPackageJson]: '{ "name": "app" }',
    [uiPackageJson]: '{ "name": "ui" }',
  };

  beforeEach(() => {
    vol.reset();
    vol.fromJSON({ ...packageJsons, [resolve(appDir, '.storybook/preview.tsx')]: '' });
    vi.mocked(logger.warn).mockImplementation(() => {});
    for (const story of [appStory, uiStory, looseStory]) {
      addSource(story, csf3Story);
    }
  });

  afterEach(() => {
    vi.mocked(logger.warn).mockReset();
  });

  const migrate = (
    configFolder: string,
    {
      dryRun = false,
      operationDir = appDir,
      storiesPaths = [appStory, looseStory, uiStory],
      glob,
    }: { dryRun?: boolean; operationDir?: string; storiesPaths?: string[]; glob?: string } = {}
  ) => {
    const configDir = resolve(operationDir, configFolder);
    return csfFactories.run({
      dryRun,
      glob,
      configDir,
      mainConfigPath: resolve(configDir, 'main.ts'),
      previewConfigPath: resolve(configDir, 'preview.tsx'),
      mainConfig: { stories: [] },
      storiesPaths,
      packageManager: {
        primaryPackageJson: {
          packageJson: { name: 'app' },
          operationDir,
          packageJsonPath: resolve(operationDir, 'package.json'),
        },
        writePackageJson: (packageJson: object, dir: string) =>
          vol.writeFileSync(resolve(dir, 'package.json'), JSON.stringify(packageJson)),
      } as unknown as JsPackageManager,
      result: null,
      storybookVersion: '11.0.0',
      yes: true,
    });
  };
  const readPackageJsons = () =>
    Object.fromEntries(
      Object.keys(packageJsons).map((file) => [file, vol.readFileSync(file, 'utf8')])
    );
  const warnings = () => vi.mocked(logger.warn).mock.calls.map(([message]) => String(message));
  const afterRun = (file: string) => written.get(file) ?? sources.get(file);

  describe('with a .rnstorybook config', () => {
    it('converts only the stories of its package and names the others', async () => {
      await migrate('.rnstorybook');

      expect(written.get(appStory)).toContain("import preview from '#.storybook/preview';");
      expect(afterRun(uiStory)).toBe(csf3Story);
      expect(afterRun(looseStory)).toBe(csf3Story);
      expect(vol.readFileSync(uiPackageJson, 'utf8')).toBe(packageJsons[uiPackageJson]);
      expect(warnings()).toEqual([
        expect.stringMatching(
          /^Left 2 story files unchanged[\s\S]*packages\/ui\/src\/Label\.stories\.tsx[\s\S]*shared\/Card\.stories\.tsx/
        ),
      ]);
    });

    it('converts the stories of its package when the config is reached through a link', async () => {
      vol.symlinkSync(resolve('/repo/apps'), resolve('/linked'));

      await migrate('.rnstorybook', { operationDir: resolve('/linked/app') });

      expect(written.get(appStory)).toContain("import preview from '#.storybook/preview';");
      expect(afterRun(uiStory)).toBe(csf3Story);
    });

    it('writes no package.json in a dry run and still names the stories it would leave', async () => {
      await migrate('.rnstorybook', { dryRun: true });

      expect(readPackageJsons()).toEqual(packageJsons);
      expect(vi.mocked(logger.step)).toHaveBeenCalledWith(
        expect.stringContaining('Would add an imports map in')
      );
      expect(warnings()).toEqual([
        expect.stringMatching(/^Would leave 2 story files unchanged[\s\S]*Label\.stories\.tsx/),
      ]);
    });

    it('leaves a story of its package that reuses the args of a story outside it', async () => {
      const reuseStory = resolve(appDir, 'src/Reuse.stories.tsx');
      const reuseSource = dedent`
        import { Primary } from '../../../packages/ui/src/Label.stories';
        export default { component: Primary.component };
        export const Reused = { args: { ...Primary.args } };
      `;
      addSource(reuseStory, reuseSource);

      await migrate('.rnstorybook', { storiesPaths: [appStory, reuseStory, uiStory] });

      expect(written.get(appStory)).toContain("import preview from '#.storybook/preview';");
      expect(afterRun(reuseStory)).toBe(reuseSource);
      expect(warnings()).toEqual([
        expect.stringMatching(/Label\.stories\.tsx[\s\S]*src\/Reuse\.stories\.tsx/),
      ]);
    });

    it('leaves a story of its package whose args a story outside it reuses', async () => {
      const reuseStory = resolve('/repo/packages/ui/src/Reuse.stories.tsx');
      addSource(
        reuseStory,
        dedent`
          import * as AppStories from '../../../apps/app/src/Text.stories.tsx';
          export default { component: AppStories.default.component };
          export const Reused = { args: { ...AppStories.Primary.args } };
        `
      );

      await migrate('.rnstorybook', { storiesPaths: [appStory, reuseStory] });

      expect(afterRun(appStory)).toBe(csf3Story);
      expect(warnings()).toEqual([
        expect.stringMatching(/Reuse\.stories\.tsx[\s\S]*Text\.stories/),
      ]);
    });

    it('names one story in the singular', async () => {
      await migrate('.rnstorybook', { storiesPaths: [appStory, uiStory] });

      expect(warnings()).toEqual([
        expect.stringMatching(/^Left 1 story file unchanged, because its nearest package.json/),
      ]);
    });

    it('names the first ten stories it leaves and counts the rest', async () => {
      const uiStories = Array.from({ length: 12 }, (_, index) =>
        resolve(`/repo/packages/ui/src/Extra${String(index).padStart(2, '0')}.stories.tsx`)
      );
      uiStories.forEach((story) => addSource(story, csf3Story));

      await migrate('.rnstorybook', { storiesPaths: [appStory, ...uiStories.toReversed()] });

      const [warning] = warnings();
      expect(warning).toContain('Extra09.stories.tsx');
      expect(warning).not.toContain('Extra10.stories.tsx');
      expect(warning).toContain('- and 2 more');
    });

    it('leaves the stories outside its package that --glob matches', async () => {
      vi.mocked(globby).mockResolvedValue([appStory, uiStory]);

      await migrate('.rnstorybook', { glob: '../../**/*.stories.tsx' });

      expect(written.get(appStory)).toContain("import preview from '#.storybook/preview';");
      expect(afterRun(uiStory)).toBe(csf3Story);
      expect(warnings()).toEqual([expect.stringContaining('packages/ui/src/Label.stories.tsx')]);
    });
  });

  it('converts every story with a .storybook config and no .rnstorybook next to it', async () => {
    await migrate('.storybook');

    for (const story of [appStory, uiStory, looseStory]) {
      expect(written.get(story)).toContain('const meta = preview.meta({ component: Label });');
    }
    expect(warnings()).toEqual([]);
  });
});

it('skips the stories but migrates main and preview when the main config only has MDX files', async () => {
  const { paths, written } = await migrateProject('.storybook', {
    storyFiles: ['Introduction.mdx'],
  });

  expect(vi.mocked(runCodemod).mock.calls.map(([files]) => files)).toEqual([
    [paths.main],
    [paths.preview],
  ]);
  expect(written.get(paths.main)).toContain('defineMain');
  expect(written.get(paths.preview)).toContain('definePreview');
});

it('skips the story files of the main config inside node_modules', async () => {
  const { paths } = await migrateProject('.storybook', {
    storyFiles: ['stories/Button.stories.tsx', 'node_modules/ui/Card.stories.tsx'],
  });

  expect(vi.mocked(runCodemod).mock.calls[0][0]).toEqual([paths.story]);
});

it('migrates a story once when overlapping stories entries both match it', async () => {
  const { paths } = await migrateProject('.storybook', {
    storyFiles: ['stories/Button.stories.tsx', 'stories/Button.stories.tsx'],
  });

  expect(vi.mocked(runCodemod).mock.calls[0][0]).toEqual([paths.story]);
});

it.each(['false', 'true'])(
  'migrates the files of --glob when IN_STORYBOOK_SANDBOX is %s',
  async (inSandbox) => {
    vi.stubEnv('IN_STORYBOOK_SANDBOX', inSandbox);
    vi.mocked(globby).mockResolvedValue([starterStory]);

    const { written } = await migrateProject('.storybook', { glob: 'src/**/*.stories.tsx' });

    expect(vi.mocked(globby)).toHaveBeenCalledWith('src/**/*.stories.tsx', expect.anything());
    expect(written.get(starterStory)).toContain('export const Primary = meta.story(');
  }
);

describe('in a sandbox', () => {
  beforeEach(() => {
    vi.stubEnv('IN_STORYBOOK_SANDBOX', 'true');
  });

  it('migrates only the starter stories', async () => {
    vi.mocked(globby).mockResolvedValue([starterStory]);

    const { written } = await migrateProject('.storybook');

    expect(vi.mocked(globby)).toHaveBeenCalledWith(SANDBOX_STORIES_GLOB, expect.anything());
    expect(written.get(starterStory)).toContain('export const Primary = meta.story(');
  });

  it('writes no imports map in a dry run', async () => {
    vi.mocked(globby).mockResolvedValue([starterStory]);

    const { writePackageJson } = await migrateProject('.storybook', { dryRun: true });

    expect(writePackageJson).not.toHaveBeenCalled();
    expect(vi.mocked(logger.step)).toHaveBeenCalledWith(
      expect.stringContaining('Would add an imports map in')
    );
  });
});

describe('a .storybook config without a framework next to a .rnstorybook folder', () => {
  beforeEach(() => {
    vol.mkdirSync(resolve(projectDir, '.rnstorybook'));
  });

  it('keeps the placeholder framework', async () => {
    const { paths, written } = await migrateProject('.storybook');

    expect(written.get(paths.main)).toMatch(
      /import { defineMain } from ['"]@storybook\/your-framework-here\/node['"]/
    );
    expect(written.get(paths.preview)).toMatch(
      /import { definePreview } from ['"]@storybook\/your-framework-here['"]/
    );
  });
});

it('logs Windows preview and package.json paths with forward slashes', async () => {
  vi.stubEnv('IN_STORYBOOK_SANDBOX', '');
  vi.mocked(prompt.select).mockResolvedValue(true);
  vi.mocked(runCodemod).mockResolvedValue({ files: [], errorCount: 0 });
  vi.mocked(syncStorybookAddons).mockResolvedValue(undefined);
  const logBox = vi.mocked(logger.logBox).mockImplementation(() => {});
  const step = vi.mocked(logger.step).mockImplementation(() => {});

  await csfFactories.run({
    dryRun: true,
    yes: false,
    glob: '**/*.stories.tsx',
    mainConfig: {} as any,
    mainConfigPath: '.storybook\\main.ts',
    previewConfigPath: '.storybook\\preview.tsx',
    configDir: '.storybook',
    packageManager: {
      primaryPackageJson: {
        packageJson: {},
        operationDir: 'C:\\project',
        packageJsonPath: 'C:\\project\\package.json',
      },
      writePackageJson: vi.fn(),
    } as any,
  } as any);

  expect(logBox.mock.calls[0][0]).toContain('.storybook/preview.tsx');
  expect(step.mock.calls.map(([message]) => message)).toContainEqual(
    expect.stringContaining('C:/project/package.json')
  );
});
