import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { stripVTControlCharacters } from 'node:util';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { fs as memoryFs, vol } from 'memfs';

import { warnOnIgnoredPreviewAnnotations } from './warnOnIgnoredPreviewAnnotations.ts';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const configDir = '/project/.storybook';
const previewAnnotations = ['./.storybook/theme.ts', './.storybook/init.ts'];

const csfFactoryPreview = `
  import { definePreview } from '@storybook/react-vite';
  export default definePreview({});
`;

const loggedWarning = () =>
  stripVTControlCharacters(vi.mocked(logger.warn).mock.calls[0][0] as string);

beforeEach(() => {
  vol.reset();
  vi.mocked(existsSync).mockImplementation(memoryFs.existsSync as typeof existsSync);
  vi.mocked(readFile).mockImplementation(memoryFs.promises.readFile as typeof readFile);
  vi.mocked(logger.warn).mockImplementation(() => {});
});

afterEach(() => {
  vi.mocked(existsSync).mockReset();
  vi.mocked(readFile).mockReset();
});

describe('warnOnIgnoredPreviewAnnotations', () => {
  describe.each(['preview.ts', 'config.ts'])('with definePreview in %s', (fileName) => {
    beforeEach(() => {
      vol.fromJSON({ [`${configDir}/${fileName}`]: csfFactoryPreview });
    });

    it('lists the entries and explains where to register them', async () => {
      await warnOnIgnoredPreviewAnnotations(configDir, { previewAnnotations });

      expect(logger.warn).toHaveBeenCalledOnce();
      expect(loggedWarning()).toMatchInlineSnapshot(`
        "The annotations from previewAnnotations in your main config are not applied, because your preview config uses definePreview.

        - ./.storybook/theme.ts
        - ./.storybook/init.ts

        Import those files in your preview config and add them to the addons of definePreview instead. For example:

        import * as annotations from './annotations';

        export default definePreview({
          addons: [annotations],
        });"
      `);
    });

    it('explains where to register the entries of a function', async () => {
      await warnOnIgnoredPreviewAnnotations(configDir, {
        previewAnnotations: (entries = []) => [...entries, ...previewAnnotations],
      });

      expect(logger.warn).toHaveBeenCalledOnce();
      expect(loggedWarning()).toMatchInlineSnapshot(`
        "The annotations from previewAnnotations in your main config are not applied, because your preview config uses definePreview.

        Import those files in your preview config and add them to the addons of definePreview instead. For example:

        import * as annotations from './annotations';

        export default definePreview({
          addons: [annotations],
        });"
      `);
    });

    it.each([
      { name: 'no previewAnnotations', entries: undefined },
      { name: 'empty previewAnnotations', entries: [] },
    ])('stays silent with $name', async ({ entries }) => {
      await warnOnIgnoredPreviewAnnotations(configDir, { previewAnnotations: entries });

      expect(logger.warn).not.toHaveBeenCalled();
    });
  });

  describe('with a preview that exports a plain object', () => {
    beforeEach(() => {
      vol.fromJSON({ [`${configDir}/preview.ts`]: 'export default {};' });
    });

    it('stays silent', async () => {
      await warnOnIgnoredPreviewAnnotations(configDir, { previewAnnotations });

      expect(logger.warn).not.toHaveBeenCalled();
    });
  });

  it('stays silent without a preview file', async () => {
    await warnOnIgnoredPreviewAnnotations(configDir, { previewAnnotations });

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
