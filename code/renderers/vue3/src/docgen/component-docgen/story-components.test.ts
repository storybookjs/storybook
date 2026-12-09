import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';

import type { BuildDocgenContext } from './build-docgen.ts';
import { createSharedMetaSources } from './component-meta/component-meta.ts';
import { VueComponentMetaManager } from './component-meta/vue-project-manager.ts';
import { buildStoryComponentsPayload } from './story-components.ts';

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

const manager = new VueComponentMetaManager(ts);
afterAll(() => manager.dispose());

const storyComponentsFor = async (
  importPath: string,
  title: string,
  context: Partial<BuildDocgenContext> = {}
) => {
  const entry: IndexEntry = {
    type: 'story',
    subtype: 'story',
    id: `${title.toLowerCase().replace(/\W+/g, '-')}--default`,
    name: 'Default',
    title,
    importPath,
  };
  const payload = await buildStoryComponentsPayload(
    { entry, storyComponents: true },
    {
      getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
      resolvePath: (path) => join(fixturesDir, path),
      typescript: ts,
      ...context,
    }
  );
  return payload?.storyComponents;
};

const panel = ['./story-components/Panel.stories.ts', 'Example/Panel'] as const;
const noMeta = ['./story-components/NoMeta.stories.ts', 'Example/NoMeta'] as const;

describe('buildStoryComponentsPayload', () => {
  it('names the components among what the story file imports of the project', async () => {
    const components = await storyComponentsFor(...panel);

    expect(Object.keys(components ?? {})).toEqual(['Button', 'Pill', 'Card', 'cardHeader', 'Tag']);
  });

  it('gives a component its description, and its props, events and slots as argTypes', async () => {
    const components = await storyComponentsFor(...panel);

    expect(components?.Button.argTypes.label).toMatchObject({
      description: 'Text shown inside the button.',
      type: { name: 'string', required: true },
    });
    expect(components?.Button.argTypes.size.type).toEqual({
      name: 'enum',
      value: ['small', 'large'],
      required: false,
    });
    expect(components?.Button.argTypes.click.table?.category).toBe('events');
    expect(components?.Button.argTypes.icon.table?.category).toBe('slots');
    expect(components?.Tag.description).toBe('A tag that labels an item.');
  });

  it('follows a barrel to the props of the component it re-exports', async () => {
    const components = await storyComponentsFor(...panel);

    expect(components?.Pill.argTypes.tone.type).toEqual({
      name: 'enum',
      value: ['info', 'warn'],
      required: false,
    });
  });

  it('names a `.vue` file by the name it is imported under, whatever its case and the meta', async () => {
    const components = await storyComponentsFor(...noMeta);

    expect(Object.keys(components ?? {})).toEqual(['readButton']);
  });

  it('names what the meta names, through a cast and whatever the case of the name', async () => {
    const components = await storyComponentsFor(
      './story-components/CastMeta.stories.ts',
      'Example/CastMeta'
    );

    expect(Object.keys(components ?? {})).toEqual(['tag']);
  });

  it('keeps the other components when the props of one cannot be read', async () => {
    const components = await storyComponentsFor(...panel, {
      getChecker: (componentPath) => {
        if (componentPath.endsWith('CardHeader.vue')) {
          throw new Error('The checker cannot read this file.');
        }
        return manager.getCheckerForFile(componentPath);
      },
    });

    expect(Object.keys(components ?? {})).toEqual(['Button', 'Pill', 'Card', 'Tag']);
  });

  it('answers nothing for a file that cannot be parsed as a story file', async () => {
    await expect(
      storyComponentsFor('./story-components/panel.css', 'Example/Unparseable')
    ).resolves.toBeUndefined();
  });

  it('reads a component file once for the inputs that share a reader', async () => {
    const buttonPath = join(fixturesDir, 'Button.vue');
    const getExportNames = vi.spyOn(manager.getCheckerForFile(buttonPath), 'getExportNames');
    const collectMetaSources = createSharedMetaSources();

    await storyComponentsFor(...panel, { collectMetaSources });
    await storyComponentsFor(...noMeta, { collectMetaSources });

    expect(getExportNames.mock.calls.filter(([path]) => path === buttonPath)).toHaveLength(1);
  });
});
