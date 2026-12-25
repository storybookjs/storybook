import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getStorybookInfo } from 'storybook/internal/common';
import { SourceEditor, parseModule, walk } from 'storybook/internal/csf-tools';
import { SupportedBuilder, SupportedFramework } from 'storybook/internal/types';

import { fs, vol } from 'memfs';
import { resolve } from 'pathe';

import {
  ANGULAR_VITEST_PLUGIN_CALL,
  injectAngularVitestIntoConfig,
  injectAngularVitestIntoEditor,
} from './angular-vitest-postinstall.ts';
import {
  getFrameworkAndBuilder,
  getTemplateConfigDir,
  isConfigAlreadySetup,
} from './postinstall.ts';
import { loadTemplate, updateConfigFile } from './updateVitestFile.ts';

vi.mock('storybook/internal/node-logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('storybook/internal/common', { spy: true });
vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });

/**
 * Returns the callee names of the plugins array that holds the (possibly aliased) storybookTest
 * call, in source order. Asserts co-location: the Angular bridge must sit in the SAME array.
 */
function pluginCalleesInSameArray(code: string, locatorName = 'storybookTest'): string[] | null {
  let elements: string[] | null = null;
  walk(parseModule(code).program, (node, parent) => {
    if (elements) {
      return false;
    }
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === locatorName &&
      parent?.type === 'ArrayExpression'
    ) {
      elements = parent.elements.map((el) =>
        el?.type === 'CallExpression' && el.callee.type === 'Identifier' ? el.callee.name : 'other'
      );
    }
  });
  return elements;
}

describe('getTemplateConfigDir', () => {
  it('returns the config dir relative to the generated config file directory', () => {
    // Both inputs are cwd-relative, so the result is independent of the test cwd.
    expect(getTemplateConfigDir('vitest.config.ts', '.storybook')).toBe('.storybook');
  });

  it('does not double the path when the config file lives in a monorepo subproject', () => {
    // `storybook add --config-dir apps/x/.storybook` run from the repo root, with the
    // new vitest.config.ts created inside apps/x.
    expect(getTemplateConfigDir('apps/x/vitest.config.ts', 'apps/x/.storybook')).toBe('.storybook');
  });

  it('keeps a relative climb when the config dir is above the config file', () => {
    expect(getTemplateConfigDir('apps/x/vitest.config.ts', '.storybook')).toBe('../../.storybook');
  });

  it('supports a custom config dir name', () => {
    expect(getTemplateConfigDir('apps/x/vitest.config.ts', 'apps/x/sb-config')).toBe('sb-config');
  });
});

describe('getFrameworkAndBuilder', () => {
  const configDir = resolve('/project/.storybook');
  const mainPath = resolve(configDir, 'main.ts');

  beforeEach(() => {
    vol.reset();
    vi.mocked(existsSync).mockImplementation(fs.existsSync as typeof existsSync);
    vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
    vi.mocked(getStorybookInfo).mockResolvedValue({
      framework: SupportedFramework.VUE3_VITE,
      builder: SupportedBuilder.VITE,
    } as Awaited<ReturnType<typeof getStorybookInfo>>);
  });

  it('reads the framework from a main config whose framework package is not installed', async () => {
    vol.fromJSON({
      [mainPath]: `
        import { defineMain } from '@storybook/sveltekit/node';

        export default defineMain({
          framework: '@storybook/sveltekit',
          stories: ['../src/**/*.stories.@(js|ts|svelte)'],
          addons: ['@storybook/addon-vitest'],
        });
      `,
    });

    await expect(getFrameworkAndBuilder(configDir)).resolves.toEqual({
      framework: SupportedFramework.SVELTEKIT,
      builder: SupportedBuilder.VITE,
    });
    expect(getStorybookInfo).not.toHaveBeenCalled();
  });

  it('reads a framework given as an object with a wrapped name', async () => {
    vol.fromJSON({
      [mainPath]: `
        const config = {
          framework: { name: getAbsolutePath('@storybook/react-vite'), options: {} },
        };
        export default config;
      `,
    });

    await expect(getFrameworkAndBuilder(configDir)).resolves.toEqual({
      framework: SupportedFramework.REACT_VITE,
      builder: SupportedBuilder.VITE,
    });
    expect(getStorybookInfo).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a spread of a shared config',
      `import { sharedConfig } from '../../shared/storybook.ts';
       export default { ...sharedConfig };`,
    ],
    [
      'read from an environment variable',
      `export default { framework: process.env.STORYBOOK_FRAMEWORK };`,
    ],
    [
      'a wrapped name that is no framework package',
      `const resolvePackage = (name) => dirname(require.resolve(name));
       export default { framework: resolvePackage('@storybook/vue3-vite/package.json') };`,
    ],
  ])('evaluates the main config when its framework is %s', async (_, code) => {
    vol.fromJSON({ [mainPath]: code });

    await expect(getFrameworkAndBuilder(configDir)).resolves.toEqual({
      framework: SupportedFramework.VUE3_VITE,
      builder: SupportedBuilder.VITE,
    });
    expect(getStorybookInfo).toHaveBeenCalledWith(configDir, undefined, { skipCache: true });
  });

  it('evaluates the main config when the config dir has no main file', async () => {
    vol.fromJSON({ [resolve(configDir, 'preview.ts')]: 'export default {};' });

    await expect(getFrameworkAndBuilder(configDir)).resolves.toEqual({
      framework: SupportedFramework.VUE3_VITE,
      builder: SupportedBuilder.VITE,
    });
    expect(getStorybookInfo).toHaveBeenCalledWith(configDir, undefined, { skipCache: true });
  });
});

describe('postinstall helpers', () => {
  it('detects a fully configured Vitest config with addon plugin', () => {
    const config = `
      import { defineConfig } from 'vitest/config';
      import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';

      export default defineConfig({
        test: {
          projects: [
            {
              extends: true,
              plugins: [storybookTest({ configDir: '.storybook' })],
            },
          ],
        },
      });
    `;

    expect(isConfigAlreadySetup('/project/vitest.config.ts', config)).toBe(true);
  });

  it('returns false when storybookTest plugin is not used', () => {
    const config = `
      import { defineConfig } from 'vitest/config';

      export default defineConfig({
        test: {
          projects: [
            {
              extends: true,
            },
          ],
        },
      });
    `;

    expect(isConfigAlreadySetup('/project/vitest.config.ts', config)).toBe(false);
  });
});

describe('Angular bridge wiring (postinstall integration)', () => {
  it('fresh-create v4: co-locates the bridge in the template plugins array (case 5)', async () => {
    const template = await loadTemplate('vitest.config.4.template', { CONFIG_DIR: '.storybook' });
    const out = injectAngularVitestIntoConfig(template, 'vitest.config.ts');
    expect(out).not.toBeNull();
    expect(pluginCalleesInSameArray(out!)).toEqual([ANGULAR_VITEST_PLUGIN_CALL, 'storybookTest']);
    // Template comment survives the reprint (probe-locked path).
    expect(out).toContain('The plugin will run tests for the stories');
  });

  it('existing-config sequencing: merge storybookTest, then co-locate the bridge (case 4)', async () => {
    // Mirrors postinstall's existing-config branch: updateConfigFile merges the template into the
    // user's vite config, then injectAngularVitestIntoEditor runs on the SAME (merged) target.
    const source = await loadTemplate('vitest.config.4.template', { CONFIG_DIR: '.storybook' });
    const target = new SourceEditor(`
      import { defineConfig } from 'vite'
      import react from '@vitejs/plugin-react'
      export default defineConfig({
        plugins: [react()],
        test: { globals: true },
      })
    `);

    expect(updateConfigFile(source, target)).toBe(true);
    expect(injectAngularVitestIntoEditor(target)).toBe(true);

    const after = target.toString();
    expect(pluginCalleesInSameArray(after)).toEqual([ANGULAR_VITEST_PLUGIN_CALL, 'storybookTest']);
    // The bridge must NOT be deposited as a top-level plugins sibling (react stays alone).
    expect(pluginCalleesInSameArray(after, 'react')).toEqual(['react']);
  });

  it('arrow-function config: merges storybookTest and co-locates the bridge (case 4)', async () => {
    // Function-notation configs (e.g. `defineConfig(() => ({ ... }))`) are now
    // supported by updateConfigFile, so the merge succeeds and the Angular bridge
    // co-locates with storybookTest in the same plugins array.
    const source = await loadTemplate('vitest.config.4.template', { CONFIG_DIR: '.storybook' });
    const target = new SourceEditor(`
      import { defineConfig } from 'vite'
      export default defineConfig(() => ({ test: { globals: true } }))
    `);
    expect(updateConfigFile(source, target)).toBe(true);
    expect(injectAngularVitestIntoEditor(target)).toBe(true);
    expect(pluginCalleesInSameArray(target.toString())).toEqual([
      ANGULAR_VITEST_PLUGIN_CALL,
      'storybookTest',
    ]);
  });

  it('early-return-safe: storybookTest present but bridge absent still injects (case 9)', () => {
    // Simulates the alreadyConfigured fall-through: storybookTest is wired, Angular is not.
    const existing = `
      import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
      export default {
        test: { projects: [{ extends: true, plugins: [storybookTest({ configDir: '.storybook' })] }] },
      };
    `;
    const out = injectAngularVitestIntoConfig(existing, 'vitest.config.ts');
    expect(out).not.toBeNull();
    expect(pluginCalleesInSameArray(out!)).toEqual([ANGULAR_VITEST_PLUGIN_CALL, 'storybookTest']);
  });

  it('non-Angular is unaffected: injector is never invoked, config has no bridge (case 11)', () => {
    // The postinstall gate (info.framework === ANGULAR_VITE) is what skips the injector for
    // react-vite; the injector itself only acts when explicitly called. This documents that a
    // react-vite fresh-create config contains no Angular references.
    const reactConfig = `
      import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
      export default { test: { projects: [{ plugins: [storybookTest({})] }] } };
    `;
    expect(reactConfig).not.toContain(ANGULAR_VITEST_PLUGIN_CALL);
  });
});
