import type { IndexEntry } from 'storybook/internal/types';

import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fs as memfs, vol } from 'memfs';

import {
  type BuildStoryComponentsContext,
  buildStoryComponentsPayload,
} from './build-story-components.ts';
import { mapArgTypes } from './arg-types/map-arg-types.ts';
import type { ManifestDeclaration } from './manifest/types.ts';
import type { TagResolver } from './tag-resolver.ts';

vi.mock('node:fs', { spy: true });

beforeEach(() => {
  vol.reset();
  vi.spyOn(process, 'cwd').mockReturnValue('/workspace');
  vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const entry: IndexEntry = {
  id: 'fixture--basic',
  name: 'Basic',
  title: 'Example/Fixture',
  type: 'story',
  subtype: 'story',
  importPath: './input.stories.ts',
};

const givenStoryFile = (code: string): void => {
  vol.fromNestedJSON({ '/workspace/input.stories.ts': code });
};

const element = (
  tagName: string,
  rest: Partial<ManifestDeclaration> = {}
): ManifestDeclaration => ({
  name: tagName,
  kind: 'class',
  customElement: true,
  tagName,
  ...rest,
});

const resolving = (...declarations: ManifestDeclaration[]) => ({
  find: vi.fn<TagResolver['find']>(async (tag) => {
    const declaration = declarations.find((candidate) => candidate.tagName === tag);
    return declaration
      ? { declaration, manifestPath: 'custom-elements.json' }
      : { name: 'tag-not-found', message: `No declaration for "${tag}"` };
  }),
});

const declaring = (...declarations: ManifestDeclaration[]) => {
  const resolver = resolving(...declarations);
  return {
    find: resolver.find,
    context: { resolver, namedTagResolver: resolver } satisfies BuildStoryComponentsContext,
  };
};

const storyComponents = async (context: BuildStoryComponentsContext) =>
  (await buildStoryComponentsPayload({ entry, storyComponents: true }, context))?.storyComponents;

describe('buildStoryComponentsPayload', () => {
  it('documents an element with its own description and the argTypes of its declaration', async () => {
    givenStoryFile("export default { component: 'x-button' };");
    const button = element('x-button', {
      description: 'A button.\n\n@summary Short.',
      attributes: [
        { name: 'size', description: 'How large it is.', type: { text: "'small' | 'large'" } },
      ],
    });

    await expect(storyComponents(declaring(button).context)).resolves.toEqual({
      'x-button': { description: 'A button.', argTypes: mapArgTypes(button) },
    });
  });

  it('names the element of the meta and every element the code of the file writes', async () => {
    givenStoryFile(`
      import { html } from 'lit';
      export default { component: 'x-card' };
      export const Basic = {
        render: () => html\`
          <x-card><X-Icon name="star"></X-Icon><x-badge\${attrs}>New</x-badge></x-card>
        \`,
      };
      export const Slotted = { args: { 'default-slot': '<x-avatar.round></x-avatar.round>' } };
    `);
    const { context } = declaring(
      element('x-card'),
      element('x-icon'),
      element('x-badge'),
      element('x-avatar.round'),
      element('x-unused')
    );

    expect(Object.keys((await storyComponents(context)) ?? {})).toEqual([
      'x-avatar.round',
      'x-badge',
      'x-card',
      'x-icon',
    ]);
  });

  it('asks for each named tag once, from the story file', async () => {
    givenStoryFile(`
      export default { component: 'x-card' };
      export const Basic = { render: () => '<x-card></x-card><x-card></x-card><div></div>' };
    `);
    const { context, find } = declaring(element('x-card'));

    await storyComponents(context);

    expect(find.mock.calls).toEqual([['x-card', { storyFilePath: '/workspace/input.stories.ts' }]]);
  });

  it('resolves the tag of the meta as the docgen of the file does, and the others as named tags', async () => {
    givenStoryFile(`
      export default { component: 'x-card' };
      export const Basic = { render: () => '<x-card><x-icon></x-icon><x-badge></x-badge></x-card>' };
    `);
    const resolver = resolving(element('x-card'), element('x-icon'));
    const namedTagResolver = resolving(element('x-badge'));

    expect(Object.keys((await storyComponents({ resolver, namedTagResolver })) ?? {})).toEqual([
      'x-badge',
      'x-card',
    ]);
    expect(resolver.find.mock.calls.map(([tag]) => tag)).toEqual(['x-card']);
  });

  it('leaves out a tag that has no declaration and keeps the others', async () => {
    givenStoryFile(`
      export default { component: 'x-card' };
      export const Basic = { render: () => '<x-card><font-face></font-face></x-card>' };
    `);
    const { context } = declaring(element('x-card'));

    expect(Object.keys((await storyComponents(context)) ?? {})).toEqual(['x-card']);
  });

  it('answers the elements of a file whose meta names no element', async () => {
    givenStoryFile(`
      export default { title: 'Example/Fixture' };
      export const Basic = { render: () => '<x-card></x-card>' };
    `);
    const { context } = declaring(element('x-card'));

    await expect(
      buildStoryComponentsPayload({ entry, storyComponents: true }, context)
    ).resolves.toEqual({
      id: 'fixture',
      name: 'Fixture',
      path: './input.stories.ts',
      jsDocTags: {},
      storyComponents: { 'x-card': { description: undefined, argTypes: {} } },
    });
  });

  it('names every element of the manifests too, and the declaration a story file resolves first', async () => {
    givenStoryFile(`
      export default { component: 'x-card' };
      export const Basic = { render: () => '<x-card></x-card>' };
    `);
    const card = element('x-card', { description: 'From the sources.' });
    const { context } = declaring(card);
    const tags = new Map(
      [element('x-card'), element('x-badge')].map((declaration) => [
        declaration.tagName!,
        { declaration, manifestPath: 'custom-elements.json' },
      ])
    );
    const manifest = { refresh: async () => ({ tags, errors: [], paths: [] }) };

    await expect(storyComponents({ ...context, manifest })).resolves.toEqual({
      'x-card': { description: 'From the sources.', argTypes: {} },
      'x-badge': { description: undefined, argTypes: {} },
    });
  });

  it('answers without elements for a file that names none', async () => {
    givenStoryFile("export default { title: 'Example/Fixture' };");

    await expect(storyComponents(declaring().context)).resolves.toEqual({});
  });

  it('has no answer for a story file that cannot be parsed', async () => {
    givenStoryFile('export default {');

    await expect(
      buildStoryComponentsPayload({ entry, storyComponents: true }, declaring().context)
    ).resolves.toBeUndefined();
  });
});
