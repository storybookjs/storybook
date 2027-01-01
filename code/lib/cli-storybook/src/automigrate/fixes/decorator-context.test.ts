import { readFile, writeFile } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { formatExistingFile, JsPackageManager } from 'storybook/internal/common';

import { fs, vol } from 'memfs';
import { resolve } from 'pathe';

import { checkFix, runFix } from '../helpers/fix-test-utils.ts';
import { decoratorContext } from './decorator-context.ts';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/common', { spy: true });

const previewConfigPath = resolve('.storybook/preview.jsx');
const options = {
  packageManager: vi.mocked(JsPackageManager.prototype),
  mainConfig: { stories: [] },
  mainConfigPath: resolve('.storybook/main.js'),
  configDir: resolve('.storybook'),
  storybookVersion: '11.0.0',
  previewConfigPath,
  storiesPaths: [],
};

beforeEach(() => {
  vol.reset();
  vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
  vi.mocked(writeFile).mockImplementation(fs.promises.writeFile as typeof writeFile);
  vi.mocked(formatExistingFile).mockImplementation(async (_path, source) => source);
});

afterEach(() => {
  vi.mocked(readFile).mockRestore();
  vi.mocked(writeFile).mockRestore();
  vi.mocked(formatExistingFile).mockRestore();
});

describe('decorator-context', () => {
  it('updates the preview decorator without changing other bindings', async () => {
    const source = `export const decorators = [
  (Story, context) => {
    const custom = context.kind.split('/')[2];
    const labels = items.map(context => context.story);
    return <Story label={context.story} />;
  },
];`;
    vol.fromJSON({ [previewConfigPath]: source });
    expect(await checkFix(decoratorContext, options)).toEqual({});
    expect(fs.readFileSync(previewConfigPath, 'utf8')).toBe(source);
    expect(await runFix(decoratorContext, { ...options, result: {} })).toEqual([]);
    expect(fs.readFileSync(previewConfigPath, 'utf8')).toMatchInlineSnapshot(`
      "export const decorators = [
        (Story, context) => {
          const custom = context.title.split('/')[2];
          const labels = items.map(context => context.story);
          return <Story label={context.name} />;
        },
      ];"
    `);
    expect(await checkFix(decoratorContext, options)).toBeNull();
  });

  it('handles static keys and closures in a factory preview', async () => {
    vol.fromJSON({
      [previewConfigPath]: `export default definePreview({
  decorators: [external, function (Story, ctx) {
    return () => Story(ctx?.kind, ctx['story'], ctx[story], ctx.args.kind);
  }],
});`,
    });
    expect(await runFix(decoratorContext, { ...options, result: {} })).toEqual([]);
    expect(fs.readFileSync(previewConfigPath, 'utf8')).toMatchInlineSnapshot(`
      "export default definePreview({
        decorators: [external, function (Story, ctx) {
          return () => Story(ctx?.title, ctx['name'], ctx[story], ctx.args.kind);
        }],
      });"
    `);
  });

  it('ignores other callbacks and reassigned parameters', async () => {
    vol.fromJSON({
      [previewConfigPath]: `export default {
  decorators: [(Story, ctx) => { ctx = other; return Story(ctx.kind); }],
  parameters: { render: (a, ctx) => ctx.story },
};`,
    });
    expect(await checkFix(decoratorContext, options)).toBeNull();
  });
});
