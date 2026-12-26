import { JsPackageManagerFactory, PackageManagerName } from 'storybook/internal/common';
import { SupportedRenderer } from 'storybook/internal/types';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProjectInfo } from '../../project-info.ts';
import { frameworkToRendererMap } from '../framework-renderer.ts';
import { DEFAULT_PROMPT_NAME, getSetupMarkdownOutput, PROMPT_NAMES } from './index.ts';

const projectInfo: ProjectInfo = {
  storybookVersion: '10.5.0',
  majorVersion: 10,
  framework: '@storybook/react-vite',
  rendererPackage: '@storybook/react',
  renderer: SupportedRenderer.REACT,
  builderPackage: '@storybook/builder-vite',
  addons: [],
  configDir: '.storybook',
  mainConfigFile: 'main.ts',
  storiesPaths: [],
  language: 'ts',
  packageManager: JsPackageManagerFactory.getPackageManager({ force: PackageManagerName.NPM }),
  packageManagerName: 'npm',
  hasCsfFactoryPreview: false,
  needsUserOnboarding: false,
  monorepoType: undefined,
};

const mainConfigFileFor = { ts: 'main.ts', js: 'main.mjs' } as const;

afterEach(() => vi.unstubAllEnvs());

describe.each(['ts', 'js'] as const)('setup instructions in %s projects', (language) => {
  it.each([
    ['@storybook/angular-vite', SupportedRenderer.ANGULAR, 'angular'],
    ['@storybook/angular', SupportedRenderer.ANGULAR, 'angular'],
    ['@storybook/vue3-vite', SupportedRenderer.VUE3, 'vue'],
    ['@storybook/svelte-vite', SupportedRenderer.SVELTE, 'svelte'],
    ['@storybook/preact-vite', SupportedRenderer.PREACT, 'preact'],
  ] as const)(
    'keeps all prompts free of React examples for %s',
    async (framework, renderer, docsRenderer) => {
      for (const name of new Set(PROMPT_NAMES)) {
        vi.stubEnv('EVAL_SETUP_PROMPT', name);
        const { markdown, prompt } = await getSetupMarkdownOutput({
          ...projectInfo,
          framework,
          rendererPackage: frameworkToRendererMap[framework],
          renderer,
          language,
          mainConfigFile: mainConfigFileFor[language],
        });

        expect(markdown).toContain(framework);
        expect(markdown).toContain(`.storybook/${mainConfigFileFor[language]}`);
        expect(markdown).not.toMatch(/\.storybook\/main\.js\b/);
        expect(markdown).toContain(`preview.${language}`);
        expect(markdown).toContain(`*.stories.${language}`);
        expect(markdown).toContain(`renderer=${docsRenderer}&`);
        expect(markdown).toContain('return Story();');
        expect(markdown).not.toMatch(
          /\breact\b|jsx|tsx|<Story|SessionProvider|ThemeProvider|createPortal|children:/i
        );
        expect(prompt).toBe(
          ['setup', 'pattern-copy-play'].includes(name) ? DEFAULT_PROMPT_NAME : name
        );
      }
    }
  );

  it.each(['@storybook/react-vite', '@storybook/nextjs-vite'])(
    'preserves React examples for %s',
    async (framework) => {
      for (const name of [
        DEFAULT_PROMPT_NAME,
        'monorepo',
        'relaxed-limits',
        'monorepo-optimized-tests-relaxed-limits-no-story-deletion',
      ]) {
        vi.stubEnv('EVAL_SETUP_PROMPT', name);
        const { markdown } = await getSetupMarkdownOutput({ ...projectInfo, framework, language });

        expect(markdown).toContain(`preview.${language}x`);
        expect(markdown).toContain('<SessionProvider>');
        expect(markdown).toContain('<Story />');
        expect(markdown).toContain("children: 'Order now'");
        expect(markdown).toContain(`main.${language}x`);
        expect(markdown).toContain(`App.${language}x`);
        expect(markdown).toContain('providers wrapping `<App />`');
        expect(markdown).toContain('`useQuery`');
        expect(markdown).toContain('Use the **real** provider tree');
        expect(markdown).toContain("`createPortal(..., document.getElementById('foo'))`");
        expect(markdown).toContain('Copy JSX patterns');
        expect(markdown).toContain('a hex color in styled-components');
        expect(markdown).toContain("args: { children: 'Submit' }");
        expect(markdown).toContain("canvas.getByRole('button', { name: /submit/i })");
      }
    }
  );
});

it.each([false, true])(
  'uses Vue preview syntax with factory preview = %s',
  async (hasCsfFactoryPreview) => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput({
      ...projectInfo,
      framework: '@storybook/vue3-vite',
      rendererPackage: '@storybook/vue3',
      renderer: SupportedRenderer.VUE3,
      hasCsfFactoryPreview,
    });

    expect(markdown).toContain(hasCsfFactoryPreview ? 'definePreview({' : 'const preview: Preview');
    expect(markdown).not.toMatch(/react|jsx|tsx|<Story|SessionProvider/i);
  }
);

it('does not assume React when project framework metadata is unavailable', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const { markdown } = await getSetupMarkdownOutput({
    ...projectInfo,
    framework: null,
    rendererPackage: null,
    renderer: undefined,
  });

  expect(markdown).toContain('your-framework-package');
  expect(markdown).not.toMatch(/react|jsx|tsx|<Story|SessionProvider/i);
});

it('shows JavaScript main config syntax when a TypeScript project has a main.js', async () => {
  const mainConfigBlocks: string[] = [];
  for (const name of new Set(PROMPT_NAMES)) {
    vi.stubEnv('EVAL_SETUP_PROMPT', name);
    const { markdown } = await getSetupMarkdownOutput({
      ...projectInfo,
      language: 'ts',
      mainConfigFile: 'main.js',
    });
    mainConfigBlocks.push(
      ...(markdown.match(/```\w*\n\/\/ \.storybook\/main\.js\n[^`]*```/g) ?? [])
    );
  }

  expect(mainConfigBlocks.length).toBeGreaterThan(0);
  for (const block of mainConfigBlocks) {
    expect(block).toMatch(/^```js\n/);
    expect(block).not.toContain('StorybookConfig');
  }
});

it('keeps MSW and MockDate optional and installs them separately', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const { markdown } = await getSetupMarkdownOutput(projectInfo);

  expect(markdown).toContain('Add MSW only if a selected story makes network requests');
  expect(markdown).toContain(
    "Add MockDate only if a selected story's rendered output depends on the current date or time"
  );
  expect(markdown).toContain('If neither condition applies, skip this step');
  expect(markdown).not.toMatch(/npm install[^\n]*msw[^\n]*mockdate/i);
});

it('uses the detected renderer instead of guessing React from a custom framework name', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const { markdown } = await getSetupMarkdownOutput({
    ...projectInfo,
    framework: '@custom/framework',
    rendererPackage: '@storybook/vue3',
    renderer: SupportedRenderer.VUE3,
  });

  expect(markdown).toContain('@custom/framework');
  expect(markdown).not.toMatch(/react|jsx|tsx|<Story|SessionProvider/i);
});

it.each([...new Set(PROMPT_NAMES)])(
  'names no Glob or Grep tools and no broken Vitest docs link in the %s prompt',
  async (name) => {
    vi.stubEnv('EVAL_SETUP_PROMPT', name);
    const { markdown } = await getSetupMarkdownOutput(projectInfo);

    expect(markdown).not.toMatch(/\b(Glob|Grep)\b/);
    expect(markdown).not.toContain('writing-tests/vitest-plugin');
  }
);

it('only warns against npx when the project uses another package manager', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const npm = await getSetupMarkdownOutput(projectInfo);
  const pnpm = await getSetupMarkdownOutput({
    ...projectInfo,
    packageManager: JsPackageManagerFactory.getPackageManager({ force: PackageManagerName.PNPM }),
    packageManagerName: 'pnpm',
  });

  expect(npm.markdown).not.toContain('Do not use `npx`');
  expect(pnpm.markdown).toContain('Do not use `npx`');
});

it('has the agent add the Vitest addon only when the project lacks it', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const without = await getSetupMarkdownOutput(projectInfo);
  const withAddon = await getSetupMarkdownOutput({
    ...projectInfo,
    addons: ['@storybook/addon-vitest'],
  });

  expect(without.markdown).toContain('npx storybook add @storybook/addon-vitest --yes');
  expect(without.markdown).not.toContain('storybook build');
  expect(withAddon.markdown).not.toContain('storybook add @storybook/addon-vitest');
});

it('only lets the agent delete the examples that storybook init generated', async () => {
  vi.stubEnv('EVAL_SETUP_PROMPT', '');
  const { markdown } = await getSetupMarkdownOutput(projectInfo);

  expect(markdown).toContain('`Configure.mdx` next to `Button`, `Header`, and `Page`');
  expect(markdown).toContain("Don't delete any other stories.");
  expect(markdown).toContain('Never delete, move, or rewrite the stories');
  expect(markdown).toContain('add your stories to that file instead of writing a second one');
});

describe('theme wiring in the default prompt', () => {
  it('adds the Themes addon without its interactive wizard and imports the decorators by name', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput(projectInfo);

    expect(markdown).toContain(
      'npx storybook add @storybook/addon-themes --skip-postinstall --yes'
    );
    expect(markdown).toContain(
      "import { withThemeByClassName, withThemeByDataAttribute, withThemeFromJSXProvider } from '@storybook/addon-themes';"
    );
    expect(markdown).toContain('decorators` in `.storybook/preview.tsx`');
  });

  it('skips the add command when the Themes addon is already registered', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput({
      ...projectInfo,
      addons: ['@storybook/addon-themes'],
    });

    expect(markdown).not.toContain('storybook add @storybook/addon-themes');
    expect(markdown).toContain(
      'the Themes addon is already registered, so check that the decorator in `.storybook/preview.tsx` matches the switch'
    );
  });

  it('maps background options to the theme variables and makes the page background the default', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput(projectInfo);

    expect(markdown).toContain("page: { name: 'bg-page', value: 'var(--bg-page)' }");
    expect(markdown).toContain("initialGlobals: { backgrounds: { value: 'page' } }");
    // Themes that set colors literally have no variable to expose; the fallback declares them in
    // the preview head, and the variables must change per theme or the canvas stays fixed.
    expect(markdown).toContain('`previewHead` in `.storybook/main.ts`');
    expect(markdown).toContain('a value under every theme selector');
    // The step body states the goal; a Done-when line only made agents write probe stories.
    expect(markdown.split('## Done when')[1]).not.toContain('Themes addon');
  });

  it('offers the JSX provider decorator only to React projects', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput({
      ...projectInfo,
      framework: '@storybook/vue3-vite',
      rendererPackage: '@storybook/vue3',
      renderer: SupportedRenderer.VUE3,
    });

    expect(markdown).toContain('withThemeByClassName({');
    expect(markdown).toContain('withThemeByDataAttribute({');
    expect(markdown).not.toContain('withThemeFromJSXProvider');
    expect(markdown).not.toContain('theme object to a provider');
    expect(markdown).toContain('decorators` in `.storybook/preview.ts`');
  });

  it('maps the light theme to no class in the class-name example', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput(projectInfo);
    // Most apps make light the absence of the dark class; the example and its comment carry that.
    expect(markdown).toContain(
      `withThemeByClassName({ themes: { light: '', dark: 'dark' }, defaultTheme: 'light' }) // <html class="dark">`
    );
  });
});

describe('the "Done when" list in the default prompt', () => {
  // The storybook-setup skill names this list and says it includes passing story tests.
  it('includes the story test run', async () => {
    vi.stubEnv('EVAL_SETUP_PROMPT', '');
    const { markdown } = await getSetupMarkdownOutput(projectInfo);

    expect(markdown.split('## Done when')[1].split('\n## ')[0]).toContain(
      'vitest --project storybook'
    );
  });
});
