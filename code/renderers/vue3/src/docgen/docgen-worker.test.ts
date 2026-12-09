import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';

import { VueComponentMetaManager } from './component-docgen/component-meta/vue-project-manager.ts';
import { extractBatch } from './docgen-worker.ts';

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  'component-docgen/__testfixtures__'
);

const manager = new VueComponentMetaManager(ts);

const entryFor = (importPath: string, title: string): IndexEntry => ({
  type: 'story',
  subtype: 'story',
  id: `${title.toLowerCase().replace(/\W+/g, '-')}--default`,
  name: 'Default',
  title,
  importPath,
});

const button = entryFor('./Button.stories.ts', 'Example/Button');
const panel = entryFor('./story-components/Panel.stories.ts', 'Example/Panel');

// The worker resolves a story's import path against the directory the server runs from.
beforeAll(() => {
  vi.spyOn(process, 'cwd').mockReturnValue(fixturesDir);
});

afterAll(() => {
  vi.restoreAllMocks();
  manager.dispose();
});

describe('extractBatch', () => {
  it('answers each input with what it asks for, in the order of the inputs', async () => {
    const [storyComponents, docgen] = await extractBatch(manager, [
      { entry: panel, storyComponents: true },
      { entry: panel },
    ]);

    expect(storyComponents).toMatchObject({
      status: 'fulfilled',
      value: { storyComponents: { Button: { argTypes: { label: {} } }, Card: {} } },
    });
    expect(docgen).toMatchObject({
      status: 'fulfilled',
      value: { name: 'Card', argTypes: { content: {} }, subcomponents: { Header: {} } },
    });
  });

  it('settles an input that fails without failing the others', async () => {
    const [directory, docgen] = await extractBatch(manager, [
      { entry: entryFor('./subcomponents', 'Example/Directory') },
      { entry: button },
    ]);

    expect(directory.status).toBe('rejected');
    expect(docgen).toMatchObject({ status: 'fulfilled', value: { argTypes: { label: {} } } });
  });

  it('gives a component the docgen it has alone when another input read its file first', async () => {
    const [alone] = await extractBatch(manager, [{ entry: button }]);
    const [, afterPanel] = await extractBatch(manager, [
      { entry: panel, storyComponents: true },
      { entry: button },
    ]);

    expect(afterPanel).toEqual(alone);
  });
});
