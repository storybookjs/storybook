import { readFile } from 'node:fs/promises';

import { logger, once } from 'storybook/internal/node-logger';

import { fs, vol } from 'memfs';
import { resolve } from 'pathe';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { csfIndexer } from '../presets/common-preset.ts';
import { StoryIndexGenerator } from './StoryIndexGenerator.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const storyPath = resolve('src/Button.stories.ts');
const previewPath = resolve('.storybook/preview.ts');
const migrationLink =
  'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#viewportdefaultviewport-parameter-and-responsiveviewport-removed';

beforeEach(() => {
  vol.reset();
  vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
  once.clear();
});

describe('legacy viewport parameters in stories', () => {
  it.each([
    `export default { parameters: { viewport: { defaultViewport: 'mobile1' } } };
     export const Primary = {};`,
    `export default {};
     export const Primary = { parameters: { viewport: { defaultViewport: 'mobile1' } } };`,
    `export default {};
     export const Primary = () => 'Button';
     Primary.parameters = { viewport: { defaultViewport: 'mobile1' } };`,
    `const parameters = { viewport: { defaultViewport: 'mobile1' } };
     export default { parameters };
     export const Primary = {};`,
    `import preview from './preview';
     const meta = preview.meta({ parameters: { viewport: { defaultViewport: 'mobile1' } } });
     export const Primary = meta.story({});`,
    `import preview from './preview';
     const meta = preview.meta({});
     export const Primary = meta.story({ parameters: { viewport: { defaultViewport: 'mobile1' } } });`,
    `import { viewport } from './settings';
     export default {};
     export const Primary = { parameters: { viewport: { defaultViewport: viewport } } };`,
  ])('warns in the terminal without preventing indexing: %s', async (source) => {
    vol.fromJSON({ [storyPath]: source });

    const entries = await csfIndexer.createIndex(storyPath, { makeTitle: () => 'Button' });

    expect(entries).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('parameters.viewport.defaultViewport')
    );
    const message = vi.mocked(logger.warn).mock.calls[0][0];
    expect(message).toContain(storyPath);
    expect(message).toContain('Storybook 11');
    expect(message).toContain('globals');
    expect(message).toContain(migrationLink);
    expect(message).not.toContain('automigrate');
  });

  it('warns once per file across repeated indexing and multiple legacy stories', async () => {
    vol.fromJSON({
      [storyPath]: `export default { parameters: { viewport: { defaultViewport: 'mobile1' } } };
        export const Primary = { parameters: { viewport: { defaultViewport: 'mobile2' } } };
        export const Secondary = { parameters: { viewport: { defaultViewport: 'tablet' } } };`,
    });

    await csfIndexer.createIndex(storyPath, { makeTitle: () => 'Button' });
    await csfIndexer.createIndex(storyPath, { makeTitle: () => 'Button' });

    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    `export default {};
     export const Primary = { globals: { viewport: { value: 'mobile1' } } };`,
    `export default { parameters: { viewport: { options: {} } } };
     export const Primary = {};`,
    `export default {};
     export const Primary = { args: { defaultViewport: 'mobile1' } };`,
    `export default { excludeStories: ['Helper'] };
     export const Helper = { parameters: { viewport: { defaultViewport: 'mobile1' } } };
     export const Primary = {};`,
    `import { parameters } from './settings';
     export default { parameters };
     export const Primary = {};`,
  ])('does not warn without a detected legacy parameter: %s', async (source) => {
    vol.fromJSON({ [storyPath]: source });

    await csfIndexer.createIndex(storyPath, { makeTitle: () => 'Button' });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe('legacy viewport parameters in preview configuration', () => {
  const generator = new StoryIndexGenerator([], {
    workingDir: resolve('.'),
    configDir: resolve('.storybook'),
    indexers: [csfIndexer],
    docs: {},
  });

  it.each([
    `export default { parameters: { viewport: { defaultViewport: 'mobile1' } }, tags: ['autodocs'] };`,
    `export const parameters = { viewport: { defaultViewport: 'mobile1' } };
     export const tags = ['autodocs'];`,
    `import { definePreview } from '@storybook/react-vite';
     export default definePreview({ parameters: { viewport: { defaultViewport: 'mobile1' } }, tags: ['autodocs'] });`,
  ])('warns with global configuration guidance and preserves tags: %s', (source) => {
    const tags = generator.getProjectTags({ path: previewPath, code: source });
    generator.getProjectTags({ path: previewPath, code: source });

    expect(tags).toContain('autodocs');
    expect(logger.warn).toHaveBeenCalledTimes(1);
    const message = vi.mocked(logger.warn).mock.calls[0][0];
    expect(message).toContain('parameters.viewport.defaultViewport');
    expect(message).toContain(previewPath);
    expect(message).toContain('initialGlobals');
    expect(message).toContain(migrationLink);
  });

  it('does not warn for initialGlobals', () => {
    generator.getProjectTags({
      path: previewPath,
      code: `export default { initialGlobals: { viewport: { value: 'mobile1' } } };`,
    });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
