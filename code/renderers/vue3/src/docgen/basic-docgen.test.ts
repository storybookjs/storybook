import { forEachInput, forOneInput } from 'storybook/internal/common';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { DocgenPayload, IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';

import { buildDocgenPayload } from './component-docgen/build-docgen.ts';
import { VueComponentMetaManager } from './component-docgen/component-meta/vue-project-manager.ts';
import { createDocgenProvider } from './docgen-worker.ts';

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  'component-docgen/__testfixtures__'
);

// Written here and not kept as a fixture: a file that does not parse fails the formatter.
const brokenDir = mkdtempSync(join(tmpdir(), 'sb-vue-summary-'));
writeFileSync(join(brokenDir, 'Broken.stories.ts'), 'export default { component: ;');

const stories = {
  'a script setup SFC': ['./CastComponent.stories.ts', 'Example/CastComponent'],
  'a script setup SFC with a meta docblock': ['./Button.stories.ts', 'Example/Button'],
  'an options API SFC': ['./summary/OptionsApi.stories.ts', 'Example/OptionsApi'],
  'an options API SFC with a meta docblock': [
    './jsdoc/DescriptionOnlyButton.stories.ts',
    'Example/DescriptionOnlyButton',
  ],
  'an SFC with a script next to its script setup': [
    './summary/Toggle.stories.ts',
    'Example/Toggle',
  ],
  'an SFC that exports a declaration by name': ['./summary/Switch.stories.ts', 'Example/Switch'],
  'an SFC behind a barrel': ['./barrel/src/Barrel.stories.ts', 'Barrel/ViaIndex'],
  'a TS component': ['./summary/Tag.stories.ts', 'Example/Tag'],
  'a TS component with a meta docblock': ['./summary/MetaDocs.stories.ts', 'Example/MetaDocs'],
  'a TS component behind a barrel': ['./summary/Label.stories.ts', 'Example/Label'],
  'a TS component behind a barrel and a cast': [
    './summary/CastLabel.stories.ts',
    'Example/CastLabel',
  ],
  'a TS component that is a default export': ['./summary/Divider.stories.ts', 'Example/Divider'],
  'a TS component exported by an export list': ['./summary/Chip.stories.ts', 'Example/Chip'],
  'a TS component exported by name as the default': [
    './summary/Spacer.stories.ts',
    'Example/Spacer',
  ],
  'a TS component that shares its name with an interface': [
    './summary/Marker.stories.ts',
    'Example/Marker',
  ],
  'a component declared in the story file': ['./summary/Inline.stories.ts', 'Example/Inline'],
  'an import that does not resolve': [
    './MissingImportComponent.stories.ts',
    'Example/MissingImportComponent',
  ],
  'a meta without a component': ['./summary/Hook.stories.ts', 'Hooks/use Thing'],
  'a meta whose component is null': ['./NullComponent.stories.ts', 'Example/NullComponent'],
  'a story file that does not parse': [
    relative(fixturesDir, join(brokenDir, 'Broken.stories.ts')),
    'Example/Broken',
  ],
  'a story file that does not exist': ['./summary/Absent.stories.ts', 'Example/Absent'],
} satisfies Record<string, [importPath: string, title: string]>;

const entryFor = (name: keyof typeof stories): IndexEntry => {
  const [importPath, title] = stories[name];
  return {
    type: 'story',
    subtype: 'story',
    id: `${title.toLowerCase().replace(/\W+/g, '-')}--default`,
    name: 'Default',
    title,
    importPath,
  };
};

const manager = new VueComponentMetaManager(ts);

// The name and docs of a basic request, which a listing shows.
const summarize = async (entry: IndexEntry) => {
  const payload = await forOneInput(createDocgenProvider()(forEachInput(async () => undefined)))({
    entry,
    detail: 'basic',
  });
  return (
    payload && { name: payload.name, description: payload.description, summary: payload.summary }
  );
};

// The fields of a basic payload, which the full payload of the same component has too.
const basicFields = (payload: DocgenPayload | undefined) =>
  payload && {
    id: payload.id,
    name: payload.name,
    path: payload.path,
    description: payload.description,
    summary: payload.summary,
    jsDocTags: payload.jsDocTags,
  };

beforeAll(() => {
  vi.spyOn(process, 'cwd').mockReturnValue(fixturesDir);
});

afterAll(() => {
  vi.restoreAllMocks();
  manager.dispose();
  rmSync(brokenDir, { recursive: true, force: true });
});

it.each(Object.keys(stories) as (keyof typeof stories)[])(
  'describes %s at basic detail as at full detail',
  { timeout: 60_000 },
  async (name) => {
    const entry = entryFor(name);
    const docgen = await buildDocgenPayload(
      { entry },
      {
        getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
        typescript: ts,
      }
    );
    const basic = await forOneInput(createDocgenProvider()(forEachInput(async () => undefined)))({
      entry,
      detail: 'basic',
    });

    expect(basicFields(basic)).toEqual(basicFields(docgen));
  }
);

it('describes the cases above, so the comparison is not of nothing to nothing', async () => {
  const names = Object.keys(stories) as (keyof typeof stories)[];
  const summaries = await Promise.all(names.map((name) => summarize(entryFor(name))));

  expect(Object.fromEntries(summaries.map((summary, index) => [names[index], summary])))
    .toMatchInlineSnapshot(`
    {
      "a TS component": {
        "description": "A tag that labels an item.",
        "name": "Tag",
        "summary": "for labels",
      },
      "a TS component behind a barrel": {
        "description": "A tag that labels an item.",
        "name": "Label",
        "summary": "for labels",
      },
      "a TS component behind a barrel and a cast": {
        "description": "A tag that labels an item.",
        "name": "Tag",
        "summary": "for labels",
      },
      "a TS component exported by an export list": {
        "description": "Chips as the dashboard uses them.",
        "name": "Chip",
        "summary": undefined,
      },
      "a TS component exported by name as the default": {
        "description": undefined,
        "name": "Spacer",
        "summary": undefined,
      },
      "a TS component that is a default export": {
        "description": "A divider between two sections.",
        "name": "Divider",
        "summary": undefined,
      },
      "a TS component that shares its name with an interface": {
        "description": "What a marker takes.
    A marker that shares its name with an interface.",
        "name": "Marker",
        "summary": undefined,
      },
      "a TS component with a meta docblock": {
        "description": "Tags as the dashboard uses them.",
        "name": "Tag",
        "summary": "for labels",
      },
      "a component declared in the story file": {
        "description": undefined,
        "name": "Inline",
        "summary": undefined,
      },
      "a meta whose component is null": {
        "description": undefined,
        "name": "NullComponent",
        "summary": undefined,
      },
      "a meta without a component": {
        "description": undefined,
        "name": "useThing",
        "summary": undefined,
      },
      "a script setup SFC": {
        "description": undefined,
        "name": "Button",
        "summary": undefined,
      },
      "a script setup SFC with a meta docblock": {
        "description": "A button.",
        "name": "Button",
        "summary": "Clickable",
      },
      "a story file that does not exist": undefined,
      "a story file that does not parse": {
        "description": undefined,
        "name": "Broken",
        "summary": undefined,
      },
      "an SFC behind a barrel": {
        "description": undefined,
        "name": "Badge",
        "summary": undefined,
      },
      "an SFC that exports a declaration by name": {
        "description": "A switch that is exported below its declaration.",
        "name": "Switch",
        "summary": undefined,
      },
      "an SFC with a script next to its script setup": {
        "description": "A toggle that switches a setting on or off.",
        "name": "Toggle",
        "summary": undefined,
      },
      "an import that does not resolve": {
        "description": undefined,
        "name": "MissingButton",
        "summary": undefined,
      },
      "an options API SFC": {
        "description": "Component description only.",
        "name": "DescriptionOnlyButton",
        "summary": undefined,
      },
      "an options API SFC with a meta docblock": {
        "description": "Story-level description.",
        "name": "DescriptionOnlyButton",
        "summary": undefined,
      },
    }
  `);
});

describe('the files a payload was read from', () => {
  const projectDir = mkdtempSync(join(tmpdir(), 'sb-vue-dependencies-'));
  afterAll(() => rmSync(projectDir, { recursive: true, force: true }));

  const script = `<script setup lang="ts">\nimport type { Size } from './size';\ndefineProps<{ size: Size }>();\n</script>\n`;
  const files = {
    'node_modules/vue/package.json': '{"name":"vue","version":"3.5.0"}',
    'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true }, include: ['.'] }),
    'size.ts': `export type Size = 'small' | 'large';`,
    'slots.html': '<button><slot name="icon" /></button>',
    'Button.vue': `${script}<template><button><slot /></button></template>\n`,
    'Card.vue': `${script}<template src="./slots.html" />\n`,
    'Button.stories.ts': `import Button from './Button.vue';\nexport default { component: Button };\nexport const Default = {};`,
    'Card.stories.ts': `import Card from './Card.vue';\nexport default { component: Card };\nexport const Default = {};`,
  };

  it.each([
    ['Button', ['', 'Button.stories.ts', 'Button.vue', 'size.ts', 'tsconfig.json']],
    // The template is no file of the program, so what it reads is not known.
    ['Card', undefined],
  ])('are reported for %s', { timeout: 60_000 }, async (title, expected) => {
    mkdirSync(join(projectDir, 'node_modules/vue'), { recursive: true });
    Object.entries(files).forEach(([name, text]) => writeFileSync(join(projectDir, name), text));
    const provider = createDocgenProvider()(async (inputs) =>
      inputs.map(() => ({ status: 'fulfilled', value: undefined, dependencies: { files: [] } }))
    );
    const entry: IndexEntry = {
      type: 'story',
      subtype: 'story',
      id: `${title.toLowerCase()}--default`,
      name: 'Default',
      title,
      importPath: relative(fixturesDir, join(projectDir, `${title}.stories.ts`)),
    };

    const [{ dependencies }] = await provider([{ entry }]);

    expect(dependencies?.files.map((file) => relative(projectDir, file)).sort()).toEqual(expected);
  });
});
