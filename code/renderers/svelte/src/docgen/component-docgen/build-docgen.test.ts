// @vitest-environment node
import { cpSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildDocgenPayload, buildStoryComponentsPayload } from './build-docgen.ts';
import { SvelteComponentMetaManager } from './component-meta/svelte-project-manager.ts';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

const entryFor = (importPath: string) => ({
  id: 'button--primary',
  name: 'Primary',
  title: 'Button',
  type: 'story' as const,
  subtype: 'story' as const,
  importPath,
  tags: [],
});

const payloadFor = (importPath: string) =>
  buildDocgenPayload(
    { entry: entryFor(importPath) },
    { componentMetaManager: new SvelteComponentMetaManager() }
  );

const storyComponentsFor = async (importPath: string) =>
  (
    await buildStoryComponentsPayload(
      { entry: entryFor(importPath), storyComponents: true },
      { componentMetaManager: new SvelteComponentMetaManager() }
    )
  )?.storyComponents;

it('documents the subcomponents a meta lists', async () => {
  const payload = await payloadFor(join(fixtures, 'subcomponents/svelte-csf.stories.svelte'));
  expect(payload?.subcomponents?.Icon).toMatchObject({
    name: 'Icon',
    argTypes: { name: { name: 'name', type: { name: 'string', required: true } } },
    apiDescription: expect.stringContaining('export type IconProps = {'),
  });
  expect(payload?.subcomponents?.Icon?.path).toBe(
    join(fixtures, 'subcomponents/Icon.svelte').replaceAll('\\', '/')
  );
});

it('gives a subcomponent a path inside a symlinked story folder', async () => {
  const linked = join(mkdtempSync(join(tmpdir(), 'svelte-docgen-')), 'stories');
  symlinkSync(join(fixtures, 'subcomponents'), linked, 'junction');

  const payload = await payloadFor(join(linked, 'svelte-csf.stories.svelte'));

  expect(payload?.subcomponents?.Icon?.path).toBe(
    join(linked, 'Icon.svelte').replaceAll('\\', '/')
  );
});

describe('the components the markup of a story file can name', () => {
  it('documents a component as the docgen of its own story file does', async () => {
    const storyFile = join(fixtures, 'story-components/csf.stories.ts');
    const components = await storyComponentsFor(storyFile);

    expect(components?.Button).toEqual({
      description: 'A button a story can name.',
      argTypes: (await payloadFor(storyFile))?.argTypes,
    });
    expect(components?.Button.argTypes.size).toMatchObject({
      description: 'How large the button is.',
      type: { name: 'enum', value: ['small', 'medium', 'large'], required: false },
      table: { defaultValue: { summary: '"medium"' } },
    });
  });

  it('names what a CSF file imports under a name with a capital, as markup writes it', async () => {
    const components = await storyComponentsFor(join(fixtures, 'story-components/csf.stories.ts'));

    expect(Object.keys(components!)).toEqual(['Button', 'Card', 'Glyph', 'UI.Icon', 'parts.Glyph']);
    expect(Object.keys(components!.Card.argTypes)).toEqual(['title', 'children']);
    for (const name of ['Glyph', 'UI.Icon', 'parts.Glyph']) {
      expect(Object.keys(components![name].argTypes)).toEqual(['name']);
    }
    expect(components!.Glyph).not.toHaveProperty('description');
  });

  it('names what both scripts of a Svelte CSF file import, and the members its markup writes', async () => {
    const components = await storyComponentsFor(
      join(fixtures, 'story-components/svelte-csf.stories.svelte')
    );

    expect(Object.keys(components!)).toEqual(['Button', 'Glyph', 'UI.Card']);
    expect(Object.keys(components!.Glyph.argTypes)).toEqual(['name']);
    expect(Object.keys(components!['UI.Card'].argTypes)).toEqual(['title', 'children']);
  });

  it('leaves out a meta component whose name markup reads as an element', async () => {
    const components = await storyComponentsFor(
      join(fixtures, 'story-components/lowercase-meta.stories.ts')
    );

    expect(Object.keys(components!)).toEqual(['ui.Icon']);
  });

  it('names a component of a package only when the meta names it', async () => {
    const project = mkdtempSync(join(tmpdir(), 'svelte-story-components-'));
    for (const name of ['chip', 'badge']) {
      mkdirSync(join(project, 'node_modules', name), { recursive: true });
      cpSync(
        join(fixtures, 'story-components/Icon.svelte'),
        join(project, 'node_modules', name, 'index.svelte')
      );
      writeFileSync(
        join(project, 'node_modules', name, 'package.json'),
        JSON.stringify({ name, svelte: './index.svelte', exports: { '.': './index.svelte' } })
      );
    }
    cpSync(join(fixtures, 'story-components/Button.svelte'), join(project, 'Button.svelte'));
    writeFileSync(
      join(project, 'Chip.stories.ts'),
      [
        `import Badge from 'badge';`,
        `import Chip from 'chip';`,
        `import Button from './Button.svelte';`,
        `export default { component: Chip };`,
        `export const Primary = { args: { badge: Badge, button: Button } };`,
      ].join('\n')
    );

    const components = await storyComponentsFor(join(project, 'Chip.stories.ts'));

    expect(Object.keys(components!)).toEqual(['Button', 'Chip']);
  });

  it('names no component for a story file that imports none', async () => {
    const project = mkdtempSync(join(tmpdir(), 'svelte-story-components-'));
    writeFileSync(join(project, 'Empty.stories.ts'), `export default {};\nexport const A = {};`);

    await expect(storyComponentsFor(join(project, 'Empty.stories.ts'))).resolves.toEqual({});
  });

  it('gives no answer for a story file that cannot be read', async () => {
    const context = { componentMetaManager: new SvelteComponentMetaManager() };
    for (const file of ['unreadable.stories.svelte', 'missing.stories.ts']) {
      const input = {
        entry: entryFor(join(fixtures, 'story-components', file)),
        storyComponents: true,
      };
      await expect(buildStoryComponentsPayload(input, context)).resolves.toBeUndefined();
    }
  });
});
