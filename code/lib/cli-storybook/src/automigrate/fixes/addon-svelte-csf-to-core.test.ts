import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type JsPackageManager, getProjectRoot, removeAddon } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

// eslint-disable-next-line depend/ban-dependencies
import { globby } from 'globby';
import { fs, vol } from 'memfs';
import { relative } from 'pathe';
import { dedent } from 'ts-dedent';

import { createFixFiles } from '../fix-files.ts';
import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import type { CheckOptions, RunOptions } from '../types.ts';
import {
  type AddonSvelteCsfToCoreResult,
  addonSvelteCsfToCore,
} from './addon-svelte-csf-to-core.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
// The pipeline globs the config directory; real globby, reading the in-memory file system.
vi.mock('globby', async (importOriginal) => {
  const original = await importOriginal<typeof import('globby')>();
  const { globby } = original;
  const { fs: memoryFs } = await import('memfs');
  return {
    ...original,
    globby: vi.fn((patterns: string, options: object) =>
      globby(patterns, { ...options, fs: memoryFs as never })
    ),
  };
});

const MAIN = resolve('/project/.storybook/main.ts');
const DECORATORS = resolve('/project/.storybook/decorators.ts');
const STORY = resolve('/project/src/Button.stories.svelte');
const LEGACY_STORY = resolve('/project/src/Legacy.stories.svelte');
const HELPER = resolve('/project/src/lib/args.ts');
const DOCS = resolve('/project/src/Button.mdx');
// Not matched by the `stories` globs, like the folders a project leaves out of Storybook.
const UNLISTED_STORY = resolve('/project/packages/core/Login.stories.svelte');
// A story of a second Storybook in the same repository.
const OTHER_PROJECT_STORY = resolve('/project/apps/admin/src/Table.stories.svelte');
const otherProject = (framework: string) => ({
  configDir: resolve('/project/apps/admin/.storybook'),
  mainConfig: { stories: ['../src/**/*.stories.svelte'], framework },
  storiesPaths: [OTHER_PROJECT_STORY],
});

const mainConfigFile = (addon: string) => dedent`
  import type { StorybookConfig } from '@storybook/sveltekit';

  const config: StorybookConfig = {
    stories: ['../src/**/*.stories.@(ts|svelte)'],
    addons: ['@storybook/addon-docs', ${addon}],
    framework: '@storybook/sveltekit',
  };
  export default config;
`;

// On Windows, `vol.toJSON()` keys don't match `path.resolve` paths, so the tests track the paths
// they write and read them back through memfs. `vol.fromJSON` also creates the parent directories.
const written = new Set<string>();
const write = (path: string, content: string) => {
  written.add(path);
  vol.fromJSON({ [path]: content });
};
const readWritten = () =>
  Object.fromEntries([...written].map((path) => [path, fs.readFileSync(path, 'utf8')]));

// File lists show paths relative to the project root.
const listed = (path: string) => `- ${relative(resolve('/project'), path)}`;

const STORY_FILE = dedent`
  <script module>
    import { defineMeta } from '@storybook/addon-svelte-csf';
  </script>
`;

const LEGACY_STORY_FILE = dedent`
  <script>
    import { Meta, Story } from '@storybook/addon-svelte-csf';
  </script>

  <Meta title="Button" />
`;

describe('addon-svelte-csf-to-core', () => {
  const packageManagerMock = {
    getAllDependencies: vi.fn(),
    replaceDependency: vi.fn(),
    primaryPackageJson: { operationDir: resolve('/project') },
  };
  const packageManager = packageManagerMock as unknown as JsPackageManager;

  // The story paths that the `stories` globs match.
  const storyFiles = () =>
    [...written].filter(
      (path) =>
        path !== UNLISTED_STORY &&
        path !== OTHER_PROJECT_STORY &&
        (path.includes('.stories.') || path.endsWith('.mdx'))
    );

  const mainConfig = { framework: '@storybook/sveltekit', addons: ['@storybook/addon-svelte-csf'] };

  const check = (
    config: Partial<StorybookConfigRaw> = mainConfig,
    storybookVersion = '11.0.0',
    options: Partial<CheckOptions> = {}
  ) =>
    checkFix(addonSvelteCsfToCore, {
      packageManager,
      mainConfig: config,
      storybookVersion,
      storiesPaths: storyFiles(),
      configDir: resolve('/project/.storybook'),
      mainConfigPath: MAIN,
      files: createFixFiles().files,
      ...options,
    } as unknown as CheckOptions);

  // The prompt that `storybook automigrate` and `upgrade` show for the last migration.
  let shownPrompt = '';

  const migrate = async (config: Partial<StorybookConfigRaw> = mainConfig) => {
    const result = await check(config);
    shownPrompt = addonSvelteCsfToCore.prompt(result!);
    await runFix(addonSvelteCsfToCore, {
      result,
      packageManager,
      mainConfigPath: MAIN,
      configDir: resolve('/project/.storybook'),
      storiesPaths: storyFiles(),
      storybookVersion: '11.0.0',
    } as unknown as Omit<RunOptions<AddonSvelteCsfToCoreResult>, 'files'>);
    return readWritten();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vol.reset();
    written.clear();
    vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
    vi.mocked(writeFile).mockImplementation(fs.promises.writeFile as typeof writeFile);
    vi.mocked(removeAddon).mockResolvedValue(undefined);
    vi.mocked(getProjectRoot).mockReturnValue(resolve('/project'));
    packageManagerMock.primaryPackageJson.operationDir = resolve('/project');
    vi.mocked(packageManager.getAllDependencies).mockReturnValue({
      '@storybook/addon-svelte-csf': '^5.1.5',
    });
    write(MAIN, mainConfigFile("'@storybook/addon-svelte-csf'"));
    write(STORY, STORY_FILE);
  });

  describe('check', () => {
    it('applies when the addon is in addons as a string', async () => {
      await expect(check()).resolves.toEqual({
        framework: '@storybook/sveltekit',
        mainConfigPath: MAIN,
        importFiles: [STORY],
        legacyStoryFiles: [],
        legacySyntax: {},
        otherImportFiles: [],
      });
    });

    it('applies when the addon is in addons as an object', async () => {
      const result = await check({
        framework: { name: '@storybook/svelte-vite', options: {} },
        addons: [{ name: '@storybook/addon-svelte-csf', options: {} }],
      });

      expect(result?.framework).toBe('@storybook/svelte-vite');
    });

    it('applies when the addon is only a dependency, without changing the main config', async () => {
      const result = await check({ framework: '@storybook/sveltekit', addons: [] });

      expect(result).toMatchObject({ mainConfigPath: undefined, importFiles: [STORY] });
      expect(addonSvelteCsfToCore.prompt(result!)).not.toContain(MAIN);
    });

    it('reports Svelte CSF stories without defineMeta as legacy stories', async () => {
      write(LEGACY_STORY, LEGACY_STORY_FILE);

      const result = await check();

      expect(result?.legacyStoryFiles).toEqual([LEGACY_STORY]);
      expect(result?.importFiles).toEqual([STORY]);
    });

    it('reports files outside the stories and the config directory that import the addon', async () => {
      write(HELPER, "import type { Args } from '@storybook/addon-svelte-csf';");
      write(UNLISTED_STORY, STORY_FILE);

      const result = await check();

      expect(result?.importFiles).toEqual([STORY]);
      expect(result?.otherImportFiles).toEqual([UNLISTED_STORY, HELPER].sort());
    });

    it('leaves the files of another Svelte CSF project in the run to its own pass', async () => {
      // The other project's config directory exists, so only its being in the run keeps it from
      // counting as a nested project that is left out.
      write(resolve('/project/apps/admin/.storybook/main.ts'), '');
      write(OTHER_PROJECT_STORY, STORY_FILE);
      write(UNLISTED_STORY, STORY_FILE);

      const result = await check(mainConfig, '11.0.0', {
        otherProjects: [otherProject('@storybook/svelte-vite')],
      });

      expect(result?.otherImportFiles).toEqual([UNLISTED_STORY]);
    });

    it('reports the files of another project in the run that has no Svelte CSF', async () => {
      write(resolve('/project/apps/admin/.storybook/main.ts'), '');
      write(OTHER_PROJECT_STORY, STORY_FILE);

      const result = await check(mainConfig, '11.0.0', {
        otherProjects: [otherProject('@storybook/react-vite')],
      });

      expect(result?.otherImportFiles).toEqual([OTHER_PROJECT_STORY]);
    });

    it('scans the package when the config directory is not at its root', async () => {
      const configDir = resolve('/project/config/storybook');
      write(resolve(configDir, 'main.ts'), mainConfigFile("'@storybook/addon-svelte-csf'"));
      write(UNLISTED_STORY, STORY_FILE);

      const result = await check(mainConfig, '11.0.0', {
        configDir,
        mainConfigPath: resolve(configDir, 'main.ts'),
      });

      expect(result?.otherImportFiles).toEqual([UNLISTED_STORY]);
    });

    it('does not report the files of sibling packages in a monorepo', async () => {
      const projectDir = resolve('/monorepo/packages/ui');
      const configDir = resolve(projectDir, '.storybook');
      const inPackage = resolve(projectDir, 'legacy/Old.stories.svelte');
      write(resolve(configDir, 'main.ts'), mainConfigFile("'@storybook/addon-svelte-csf'"));
      write(inPackage, STORY_FILE);
      write(resolve('/monorepo/packages/other/Sibling.stories.svelte'), STORY_FILE);
      vi.mocked(getProjectRoot).mockReturnValue(resolve('/monorepo'));
      packageManagerMock.primaryPackageJson.operationDir = projectDir;

      const result = await check(mainConfig, '11.0.0', {
        storiesPaths: [],
        configDir,
        mainConfigPath: resolve(configDir, 'main.ts'),
      });

      expect(result?.otherImportFiles).toEqual([inPackage]);
    });

    // A directory name can hold glob characters, as in `packages/(web)`; they are matched literally.
    it.each([
      ['.storybook', 'packages/ui'],
      ['.rnstorybook', 'packages/ui'],
      ['.storybook', 'packages/(web)'],
      // `{a,b}` is a brace expansion and needs escaping; `[ui]` already matches literally.
      ['.storybook', 'packages/{a,b}'],
    ])(
      'leaves out a nested project with its own %s directory in %s',
      async (configName, nested) => {
        const configDir = resolve('/monorepo/.storybook');
        const nestedProjectDir = resolve('/monorepo', nested);
        const inRoot = resolve('/monorepo/legacy/Old.stories.svelte');
        write(resolve(configDir, 'main.ts'), mainConfigFile("'@storybook/addon-svelte-csf'"));
        write(
          resolve(nestedProjectDir, configName, 'main.ts'),
          mainConfigFile("'@storybook/addon-svelte-csf'")
        );
        write(inRoot, STORY_FILE);
        write(resolve(nestedProjectDir, 'src/Button.stories.svelte'), STORY_FILE);
        vi.mocked(getProjectRoot).mockReturnValue(resolve('/monorepo'));
        packageManagerMock.primaryPackageJson.operationDir = resolve('/monorepo');

        const result = await check(mainConfig, '11.0.0', {
          storiesPaths: [],
          configDir,
          mainConfigPath: resolve(configDir, 'main.ts'),
        });

        expect(result?.otherImportFiles).toEqual([inRoot]);
      }
    );

    it('leaves out the files that .gitignore leaves out', async () => {
      await check();

      // globby reads .gitignore files from the real disk, not the in-memory file system, so the
      // test checks the option rather than an ignored file.
      expect(vi.mocked(globby)).toHaveBeenCalledWith(
        ['**/*.{svelte,js,jsx,mjs,cjs,ts,tsx,mts,cts,mdx}'],
        expect.objectContaining({ gitignore: true })
      );
    });

    it('does not follow symbolic links in the directory scan by default', async () => {
      await check();

      expect(vi.mocked(globby)).toHaveBeenCalledWith(
        ['**/.storybook', '**/.rnstorybook'],
        expect.objectContaining({ onlyDirectories: true, followSymbolicLinks: false })
      );
    });

    it('does not follow symbolic links in the file scan', async () => {
      await check();

      // The directory glob already sets followSymbolicLinks: false; the file glob must too, so
      // that a symlinked nested project's files are not listed as needing manual changes when
      // that project's own migration pass will rewrite them.
      expect(vi.mocked(globby)).toHaveBeenCalledWith(
        ['**/*.{svelte,js,jsx,mjs,cjs,ts,tsx,mts,cts,mdx}'],
        expect.objectContaining({ followSymbolicLinks: false })
      );
    });

    it('skips a file it cannot read and still reports the others', async () => {
      write(HELPER, "import type { Args } from '@storybook/addon-svelte-csf';");
      write(UNLISTED_STORY, STORY_FILE);
      vi.mocked(readFile).mockImplementation((async (path: string, ...args: unknown[]) => {
        if (resolve(path) === UNLISTED_STORY) {
          throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
        }
        return fs.promises.readFile(path, ...(args as [never]));
      }) as typeof readFile);

      const result = await check();

      expect(result?.otherImportFiles).toEqual([HELPER]);
    });

    it('reports a legacy story as legacy, not as a file to change by hand', async () => {
      write(LEGACY_STORY, LEGACY_STORY_FILE);

      const result = await check();

      expect(result?.legacyStoryFiles).toEqual([LEGACY_STORY]);
      expect(result?.otherImportFiles).not.toContain(LEGACY_STORY);
    });

    it('does not report files that only mention the addon outside an import', async () => {
      write(HELPER, "export const addon = '@storybook/addon-svelte-csf';");

      const result = await check();

      expect(result?.otherImportFiles).toEqual([]);
    });

    it('returns null when the project does not use the addon', async () => {
      vi.mocked(packageManager.getAllDependencies).mockReturnValue({});

      await expect(check({ framework: '@storybook/sveltekit', addons: [] })).resolves.toBeNull();
    });

    it('returns null for frameworks without Svelte CSF', async () => {
      await expect(
        check({ ...mainConfig, framework: '@storybook/react-vite' })
      ).resolves.toBeNull();
    });

    it('returns null before Storybook 11', async () => {
      await expect(check(mainConfig, '10.4.0')).resolves.toBeNull();
    });
  });

  describe('prompt', () => {
    it('lists the files that change and the legacy stories', async () => {
      write(LEGACY_STORY, LEGACY_STORY_FILE);

      const prompt = addonSvelteCsfToCore.prompt((await check())!);

      expect(prompt).toContain(`besides package.json:\n${listed(MAIN)}\n${listed(STORY)}`);
      expect(prompt).toContain(`by hand:\n${listed(LEGACY_STORY)} (no defineMeta)`);
    });

    it('names the files outside the stories and the config directory to change by hand', async () => {
      write(UNLISTED_STORY, STORY_FILE);

      const prompt = addonSvelteCsfToCore.prompt((await check())!);

      expect(prompt).toContain(`so change them by hand:\n${listed(UNLISTED_STORY)}`);
      expect(prompt).not.toContain('Change other files that import the addon by hand.');
    });

    it('tells the user to check other files by hand when the scan finds none', async () => {
      const prompt = addonSvelteCsfToCore.prompt((await check())!);

      expect(prompt).toContain(
        `besides package.json:\n${listed(MAIN)}\n${listed(STORY)}\n\nChange other files that import the addon by hand.`
      );
    });

    it('names the files to change by hand when no file changes', async () => {
      write(STORY, '<script module></script>');
      write(UNLISTED_STORY, STORY_FILE);

      const prompt = addonSvelteCsfToCore.prompt(
        (await check({ framework: '@storybook/sveltekit', addons: [] }))!
      );

      expect(prompt).not.toContain('Files that change');
      expect(prompt).toContain(`so change them by hand:\n${listed(UNLISTED_STORY)}`);
      expect(prompt).not.toContain('Change other files that import the addon by hand.');
    });

    it('lists the main config once when it also imports the addon', async () => {
      write(
        MAIN,
        "import type { Args } from '@storybook/addon-svelte-csf';\n" +
          mainConfigFile("'@storybook/addon-svelte-csf'")
      );

      const prompt = addonSvelteCsfToCore.prompt((await check())!);

      expect(prompt.split(listed(MAIN))).toHaveLength(2);
    });
  });

  describe('run', () => {
    it('rewrites a dynamic import with a template literal', async () => {
      write(DECORATORS, 'const csf = await import(`@storybook/addon-svelte-csf`);');

      const files = await migrate();

      expect(files[DECORATORS]).toBe('const csf = await import(`@storybook/sveltekit`);');
    });

    it('leaves strings, comments and markup that name the addon unchanged', async () => {
      write(
        DECORATORS,
        dedent`
          // Moved away from '@storybook/addon-svelte-csf'
          export const snippet = "import { defineMeta } from '@storybook/addon-svelte-csf'";
          import type { Args } from '@storybook/addon-svelte-csf';
        `
      );
      write(
        STORY,
        dedent`
          <script module>
            import { defineMeta } from '@storybook/addon-svelte-csf';
          </script>

          <code>import {'{'} defineMeta {'}'} from '@storybook/addon-svelte-csf'</code>
        `
      );

      const files = await migrate();

      expect(files[DECORATORS]).toMatchInlineSnapshot(`
        "// Moved away from '@storybook/addon-svelte-csf'
        export const snippet = "import { defineMeta } from '@storybook/addon-svelte-csf'";
        import type { Args } from '@storybook/sveltekit';"
      `);
      expect(files[STORY]).toContain(
        "<code>import {'{'} defineMeta {'}'} from '@storybook/addon-svelte-csf'</code>"
      );
      expect(files[STORY]).toContain("import { defineMeta } from '@storybook/sveltekit';");
    });

    it('merges imports in a CRLF file and writes it with CRLF line endings', async () => {
      write(
        STORY,
        "<script module>\r\n  import { defineMeta } from '@storybook/addon-svelte-csf';\r\n  import { type StoryObj } from '@storybook/sveltekit';\r\n</script>\r\n"
      );

      const files = await migrate();

      expect(files[STORY]).toBe(
        "<script module>\r\n  import { defineMeta, type StoryObj } from '@storybook/sveltekit';\r\n</script>\r\n"
      );
    });

    it('treats a story as legacy when defineMeta is only in a comment, a string or markup', async () => {
      const legacyStory = dedent`
        <script>
          import { Meta } from '@storybook/addon-svelte-csf';
          // TODO: migrate to defineMeta
          const note = 'use defineMeta';
        </script>

        <Meta title="Legacy" />
        <p>Use defineMeta instead.</p>
      `;
      write(LEGACY_STORY, legacyStory);

      const files = await migrate();

      expect(files[LEGACY_STORY]).toBe(legacyStory);
      expect(shownPrompt).toContain(listed(LEGACY_STORY));
    });

    it('replaces the addon with the framework package in every package.json', async () => {
      await migrate({
        framework: '@storybook/svelte-vite',
        addons: ['@storybook/addon-svelte-csf'],
      });

      expect(vi.mocked(packageManager.replaceDependency)).toHaveBeenCalledWith(
        '@storybook/addon-svelte-csf',
        '@storybook/svelte-vite',
        '^11.0.0'
      );
    });

    it('removes the addon with removeAddon', async () => {
      await migrate();

      expect(removeAddon).toHaveBeenCalledWith('@storybook/addon-svelte-csf', {
        packageManager,
        configDir: resolve('/project/.storybook'),
        skipInstall: true,
      });
    });
    it('rewrites the imports in files of the config directory', async () => {
      write(DECORATORS, "import type { StoryContext } from '@storybook/addon-svelte-csf';");

      const files = await migrate();

      expect(files[DECORATORS]).toBe("import type { StoryContext } from '@storybook/sveltekit';");
    });

    it.each([
      ['@storybook/svelte-vite', '@storybook/svelte-vite'],
      ['@storybook/svelte-vite', { name: '@storybook/svelte-vite', options: {} }],
      ['@storybook/svelte-vite', '/project/node_modules/@storybook/svelte-vite'],
      ['@storybook/sveltekit', '@storybook/sveltekit'],
      ['@storybook/sveltekit', { name: '@storybook/sveltekit', options: {} }],
      ['@storybook/sveltekit', '/project/node_modules/@storybook/sveltekit'],
    ] as const)(
      'rewrites the imports to %s when the framework is %j',
      async (expected, framework) => {
        const files = await migrate({ framework, addons: ['@storybook/addon-svelte-csf'] });

        expect(files[STORY]).toContain(`import { defineMeta } from '${expected}';`);
      }
    );

    it('rewrites the imports in stories and MDX', async () => {
      write(DOCS, "import { defineMeta } from '@storybook/addon-svelte-csf';\n\n# Docs");

      const files = await migrate();

      expect(files[STORY]).toMatchInlineSnapshot(`
        "<script module>
          import { defineMeta } from '@storybook/sveltekit';
        </script>"
      `);
      expect(files[DOCS]).toMatchInlineSnapshot(`
        "import { defineMeta } from '@storybook/sveltekit';

        # Docs"
      `);
    });

    it('leaves files outside the stories and the config directory unchanged', async () => {
      write(HELPER, "import type { Args } from '@storybook/addon-svelte-csf';");

      const files = await migrate();

      expect(files[HELPER]).toBe("import type { Args } from '@storybook/addon-svelte-csf';");
    });

    it('keeps aliases and type imports', async () => {
      write(
        STORY,
        dedent`
          <script module lang="ts">
            import { defineMeta as dm, type Args } from '@storybook/addon-svelte-csf';
            import type { StoryContext } from "@storybook/addon-svelte-csf";
          </script>
        `
      );

      const files = await migrate();

      expect(files[STORY]).toMatchInlineSnapshot(`
        "<script module lang="ts">
          import { defineMeta as dm, type Args } from '@storybook/sveltekit';
          import type { StoryContext } from "@storybook/sveltekit";
        </script>"
      `);
    });

    it('merges the import into an existing import from the framework package', async () => {
      write(
        STORY,
        dedent`
          <script module lang="ts" generics="T extends Record<string, unknown>">
            import { defineMeta } from '@storybook/addon-svelte-csf';
            import { type StoryObj } from '@storybook/sveltekit';
            import type { Args } from '@storybook/addon-svelte-csf';
            import type { Meta } from '@storybook/sveltekit';
          </script>
        `
      );

      const files = await migrate();

      expect(files[STORY]).toMatchInlineSnapshot(`
        "<script module lang="ts" generics="T extends Record<string, unknown>">
          import { defineMeta, type StoryObj } from '@storybook/sveltekit';
          import type { Args, Meta } from '@storybook/sveltekit';
        </script>"
      `);
    });

    it('leaves legacy stories and non-import strings unchanged', async () => {
      write(LEGACY_STORY, LEGACY_STORY_FILE);
      write(DECORATORS, "export const addons = ['@storybook/addon-svelte-csf'];");

      const files = await migrate();

      expect(files[LEGACY_STORY]).toBe(LEGACY_STORY_FILE);
      expect(files[DECORATORS]).toBe("export const addons = ['@storybook/addon-svelte-csf'];");
    });

    it('does not list legacy syntax for the legacyTemplate option alone', async () => {
      await migrate({
        framework: '@storybook/sveltekit',
        addons: [{ name: '@storybook/addon-svelte-csf', options: { legacyTemplate: true } }],
      });

      expect(shownPrompt).not.toContain('legacy Svelte CSF syntax');
    });

    it('lists defineMeta stories that still use legacy Story syntax, and rewrites their imports', async () => {
      write(
        STORY,
        dedent`
          <script module>
            import { defineMeta } from '@storybook/addon-svelte-csf';
            const { Story } = defineMeta({});
          </script>

          <Story name="A" let:args><Button {...args} /></Story>
          <Story
            id="b"
            name="B"
            autodocs
            args={{ label: 'a > b' }}
          />
          <Story name="C" {source} />
        `
      );

      const files = await migrate();

      expect(files[STORY]).toContain("from '@storybook/sveltekit'");
      expect(shownPrompt).toContain(`${listed(STORY)} (let:args, id, autodocs, source)`);
    });

    it.each([
      ['a prop value named like a legacy prop', '<Story name={source} args={{ id: 1 }} />'],
      ['an unquoted value', '<Story name=autodocs />'],
      ['another component', '<StoryGrid id="grid" autodocs />'],
      ['a comment', '<!-- <Story id="old" autodocs /> -->\n<Story name="A" />'],
      [
        'a snippet parameter',
        '<Story name="A">{#snippet template(args, context)}<p>{args.id}</p>{/snippet}</Story>',
      ],
    ])('does not report legacy Story syntax for %s', async (_, markup) => {
      write(
        STORY,
        `<script module>\n  import { defineMeta } from '@storybook/addon-svelte-csf';\n  const { Story } = defineMeta({});\n</script>\n\n${markup}\n`
      );

      await migrate();

      expect(shownPrompt).not.toContain('legacy Svelte CSF syntax');
    });

    it('lists the legacy stories in the prompt', async () => {
      write(LEGACY_STORY, LEGACY_STORY_FILE);

      await migrate();

      expect(shownPrompt).toContain(listed(LEGACY_STORY));
    });

    it('does not list legacy stories when there are none', async () => {
      await migrate();

      expect(shownPrompt).not.toContain('legacy Svelte CSF syntax');
    });
  });
});
