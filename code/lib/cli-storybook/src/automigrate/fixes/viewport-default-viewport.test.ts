import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { formatExistingFile, JsPackageManager } from 'storybook/internal/common';

import { fs, vol } from 'memfs';

import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import { globaltypesDefaultValue } from './globaltypes-default-value.ts';
import { allFixes } from './index.ts';
import { viewportDefaultViewport } from './viewport-default-viewport.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/common', { spy: true });

const previewConfigPath = resolve('.storybook/preview.ts');
const storyPath = resolve('src/Button.stories.ts');
const options = {
  packageManager: vi.mocked(JsPackageManager.prototype),
  mainConfig: { stories: [] },
  mainConfigPath: resolve('.storybook/main.ts'),
  configDir: resolve('.storybook'),
  storybookVersion: '11.0.0',
  previewConfigPath,
  storiesPaths: [storyPath],
};

const migrate = async (files: { preview?: string; story?: string }) => {
  vol.fromJSON({ [previewConfigPath]: files.preview ?? '', [storyPath]: files.story ?? '' });
  const failures = await runFix(viewportDefaultViewport, { ...options, result: {} });
  return {
    failures,
    preview: fs.readFileSync(previewConfigPath, 'utf8'),
    story: fs.readFileSync(storyPath, 'utf8'),
  };
};

describe('viewport-default-viewport', () => {
  beforeEach(() => {
    vol.reset();
    vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
    vi.mocked(writeFile).mockImplementation(fs.promises.writeFile as typeof writeFile);
    vi.mocked(formatExistingFile).mockImplementation(async (_path, source) => source);
  });

  afterEach(() => {
    vi.mocked(readFile).mockRestore();
    vi.mocked(writeFile).mockRestore();
  });

  it('applies only when a file sets parameters.viewport.defaultViewport', async () => {
    vol.fromJSON({
      [previewConfigPath]: 'export default {};',
      [storyPath]: "export default { args: { defaultViewport: 'mobile1' } };",
    });
    expect(await checkFix(viewportDefaultViewport, options)).toBeNull();

    fs.writeFileSync(
      storyPath,
      "export default { parameters: { viewport: { defaultViewport: 'mobile1' } } };"
    );
    expect(await checkFix(viewportDefaultViewport, options)).toEqual({});
  });

  it('moves defaultViewport to initialGlobals in the preview, and to globals in the meta and stories', async () => {
    const { failures, preview, story } = await migrate({
      preview:
        "export default { parameters: { viewport: { defaultViewport: 'tablet', options: {} } } };",
      story: [
        "export default { parameters: { layout: 'centered', viewport: { defaultViewport: 'mobile1' } } };",
        "export const Primary = { parameters: { viewport: { defaultViewport: 'mobile2' } } };",
        'export const Secondary = {};',
      ].join('\n'),
    });

    expect(failures).toEqual([]);
    expect(preview).toMatchInlineSnapshot(
      `"export default { parameters: { viewport: { options: {} } }, initialGlobals: { viewport: { value: 'tablet' } } };"`
    );
    expect(story).toMatchInlineSnapshot(`
      "export default { parameters: { layout: 'centered' }, globals: { viewport: { value: 'mobile1' } } };
      export const Primary = { globals: { viewport: { value: 'mobile2' } } };
      export const Secondary = {};"
    `);
  });

  it('migrates CSF factories', async () => {
    const { preview, story } = await migrate({
      preview: [
        "import { definePreview } from '@storybook/react-vite';",
        "export default definePreview({ parameters: { viewport: { defaultViewport: 'tablet' } } });",
      ].join('\n'),
      story: [
        "import preview from '../.storybook/preview';",
        "const meta = preview.meta({ parameters: { viewport: { defaultViewport: 'mobile1' } } });",
        "export const Primary = meta.story({ parameters: { viewport: { defaultViewport: 'mobile2' } } });",
      ].join('\n'),
    });

    expect(preview).toMatchInlineSnapshot(`
      "import { definePreview } from '@storybook/react-vite';
      export default definePreview({ initialGlobals: { viewport: { value: 'tablet' } } });"
    `);
    expect(story).toMatchInlineSnapshot(`
      "import preview from '../.storybook/preview';
      const meta = preview.meta({ globals: { viewport: { value: 'mobile1' } } });
      export const Primary = meta.story({ globals: { viewport: { value: 'mobile2' } } });"
    `);
  });

  it('migrates a story annotated by assignment', async () => {
    const { story } = await migrate({
      story: [
        'export default {};',
        "export const Primary = () => 'Button';",
        "Primary.parameters = { layout: 'centered', viewport: { defaultViewport: 'mobile1' } };",
      ].join('\n'),
    });

    expect(story).toMatchInlineSnapshot(`
      "export default {};
      export const Primary = () => 'Button';
      Primary.parameters = { layout: 'centered' };
      Primary.globals = { viewport: { value: 'mobile1' } };"
    `);
  });

  it('keeps a viewport that is not a string literal and other viewport globals', async () => {
    const { story } = await migrate({
      story: [
        "import { viewports } from './viewports';",
        'export default {};',
        'export const Primary = { parameters: { viewport: { defaultViewport: viewports.small } }, globals: { viewport: { isRotated: true } } };',
      ].join('\n'),
    });

    expect(story).toMatchInlineSnapshot(`
      "import { viewports } from './viewports';
      export default {};
      export const Primary = { globals: { viewport: { isRotated: true, value: viewports.small } } };"
    `);
  });

  it('keeps an existing viewport global, which always won over the parameter', async () => {
    const { story } = await migrate({
      story:
        "export default { parameters: { viewport: { defaultViewport: 'mobile1' } }, globals: { viewport: { value: 'tablet' } } };",
    });

    expect(story).toMatchInlineSnapshot(
      `"export default { globals: { viewport: { value: 'tablet' } } };"`
    );
  });

  it('runs after globaltypes-default-value, so a viewport default that fix moves to initialGlobals wins', () => {
    expect(allFixes.indexOf(globaltypesDefaultValue)).toBeLessThan(
      allFixes.indexOf(viewportDefaultViewport)
    );
  });

  it('skips a file whose stories share one parameters object and reports it', async () => {
    const story = [
      "const mobile = { viewport: { defaultViewport: 'mobile1' } };",
      'export default {};',
      'export const Primary = { parameters: mobile };',
      'export const Secondary = { parameters: mobile };',
    ].join('\n');

    const result = await migrate({ story });

    expect(result.failures).toEqual([
      { file: storyPath, kind: 'story', message: expect.any(String) },
    ]);
    expect(result.story).toBe(story);
  });
});
