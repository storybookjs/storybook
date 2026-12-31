import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadConfig, readConfig } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';

import { warnOnIgnoredPreviewAnnotations } from './warnOnIgnoredPreviewAnnotations.ts';

vi.mock('storybook/internal/csf-tools', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const previewPath = '.storybook/preview.ts';

const csfFactoryPreview = `
  import { definePreview } from '@storybook/react-vite';
  export default definePreview({});
`;
const csf3Preview = 'export default {};';

const mockPreview = (code: string) =>
  vi.mocked(readConfig).mockResolvedValue(loadConfig(code, previewPath).parse());

beforeEach(() => {
  vi.mocked(logger.warn).mockImplementation(() => {});
});

describe('warnOnIgnoredPreviewAnnotations', () => {
  it('explains where to register the annotations of a definePreview preview', async () => {
    mockPreview(csfFactoryPreview);

    await warnOnIgnoredPreviewAnnotations(previewPath, { previewAnnotations: ['./annotations'] });

    expect(logger.warn).toHaveBeenCalledOnce();
    expect(stripVTControlCharacters(vi.mocked(logger.warn).mock.calls[0][0] as string))
      .toMatchInlineSnapshot(`
        "The previewAnnotations in your main config are ignored, because your preview config uses definePreview.

        Import those files in your preview config and add them to the addons of definePreview instead:

        import * as annotations from './annotations';

        export default definePreview({
          addons: [annotations],
        });"
      `);
  });

  it('warns when previewAnnotations is a function', async () => {
    mockPreview(csfFactoryPreview);

    await warnOnIgnoredPreviewAnnotations(previewPath, {
      previewAnnotations: (entries = []) => [...entries, './annotations'],
    });

    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it.each([
    { name: 'a preview without definePreview', preview: csf3Preview, entries: ['./annotations'] },
    { name: 'no previewAnnotations', preview: csfFactoryPreview, entries: undefined },
    { name: 'empty previewAnnotations', preview: csfFactoryPreview, entries: [] },
  ])('stays silent with $name', async ({ preview, entries }) => {
    mockPreview(preview);

    await warnOnIgnoredPreviewAnnotations(previewPath, { previewAnnotations: entries });

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('stays silent without a preview config', async () => {
    await warnOnIgnoredPreviewAnnotations(undefined, { previewAnnotations: ['./annotations'] });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
