import { readFile } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SourceEditor } from 'storybook/internal/csf-tools';
import {
  type SnippetTemplate,
  argChanges,
  fillTemplate,
  formatTemplate,
  printValue,
} from 'storybook/internal/docs-tools';
import type { Args, IndexEntry, PrintedStoryDoc } from 'storybook/internal/types';
import type { DocgenPayload } from 'storybook/open-service';

import { vol } from 'memfs';
import * as Vue from 'vue';
import { compileTemplate, parse } from 'vue/compiler-sfc';
import { renderToString } from 'vue/server-renderer';

import { printHole } from '../../docs/print-hole.ts';
import type { VueHolePlace } from '../../snippet-values.ts';
import { buildStoryDocsPayload } from './build-story-docs.ts';
import { expectTemplatesStripToSnippets } from './story-template.test-helpers.ts';

vi.mock('node:fs/promises', { spy: true });

const STORY_PATH = '/stories/MyButton.stories.ts';
const STORY_ID = 'example-mybutton--primary';

const DOCGEN_CATEGORIES: Record<string, string> = {
  active: 'props',
  count: 'props',
  label: 'props',
  size: 'props',
};

const docgen = (id: string, categories = DOCGEN_CATEGORIES): DocgenPayload => ({
  id,
  name: 'MyButton',
  path: STORY_PATH,
  jsDocTags: {},
  argTypes: Object.fromEntries(
    Object.entries(categories).map(([name, category]) => [
      name,
      { name, table: { category }, type: { name: 'other', value: 'unknown' } },
    ])
  ),
});

const ENTRY: IndexEntry = {
  id: 'mybutton--primary',
  name: 'Primary',
  title: 'Example/MyButton',
  type: 'story',
  subtype: 'story',
  importPath: STORY_PATH,
};

/** Resolves imports against the virtual modules a test declares, keyed by specifier. */
const referencesFor = (modules: Record<string, string>) => ({
  resolveModule: (_fromFile: string, specifier: string) => {
    const code = modules[specifier];
    if (code === undefined) {
      return undefined;
    }
    const editor = new SourceEditor(code, specifier);
    editor.parentOf(editor.program);
    return { editor, filePath: specifier };
  },
});

async function primaryStory(
  storySource: string,
  modules?: Record<string, string>,
  categories = DOCGEN_CATEGORIES
) {
  vol.fromJSON({
    [STORY_PATH]: `
import MyButton from './MyButton.vue';

const meta = { component: MyButton, title: 'Example/MyButton' };

export default meta;

${storySource}
`,
  });

  const payload = await buildStoryDocsPayload(
    { entry: ENTRY },
    {
      readDocgen: async (id) => docgen(id, categories),
      ...(modules ? { references: referencesFor(modules) } : {}),
    }
  );
  if (!payload) {
    throw new Error('Expected a story docs payload for the test story file');
  }
  expectTemplatesStripToSnippets(payload);
  return payload.stories[STORY_ID];
}

beforeEach(async () => {
  vol.reset();
  const memfs = await vi.importActual<typeof import('memfs')>('memfs');
  vi.mocked(readFile).mockImplementation(
    memfs.fs.promises.readFile as unknown as typeof import('node:fs/promises').readFile
  );
});

describe('the markup of a story', () => {
  const markupOf = (story: Awaited<ReturnType<typeof primaryStory>>) =>
    story?.snippet?.slice(story.markupRange?.start, story.markupRange?.end);

  it('is what is inside the template of the snippet, from the code of its first line', async () => {
    const story = await primaryStory(`export const Primary = { args: { label: 'Hi' } };`);
    expect(markupOf(story)).toBe('<MyButton label="Hi" />');
  });

  it('leaves out the script of a snippet that declares a value', async () => {
    const story = await primaryStory(
      `export const Primary = { args: { label: 'Hi', items: [{ id: 1 }, { id: 2 }] } };`
    );
    expect(story?.snippet).toContain('<script');
    expect(markupOf(story)).toMatch(/^<MyButton[^]*\/>$/);
    expect(markupOf(story)).not.toContain('script');
  });
});

describe('static arg resolution', () => {
  it('renders the args a spread of a local const contributes', async () => {
    const story = await primaryStory(`
const shared = { active: true, size: 'large' };
export const Primary = { args: { ...shared, label: 'Hi' } };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton active label="Hi" size="large" />
      </template>"
    `);
    expect(story?.warning).toBeUndefined();
  });

  it("renders the args a spread of a sibling story's args contributes", async () => {
    const story = await primaryStory(`
export const Base = { args: { active: true, size: 'large' } };
export const Primary = { args: { ...Base.args, label: 'Hi' } };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton active label="Hi" size="large" />
      </template>"
    `);
  });

  it('inherits the args a config-level spread copies', async () => {
    const story = await primaryStory(`
const base = { args: { active: true, label: 'Hi' } };
export const Primary = { ...base };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton active label="Hi" />
      </template>"
    `);
  });

  it('renders the args a spread of an imported object contributes', async () => {
    const story = await primaryStory(
      `
import { shared } from './shared';
export const Primary = { args: { ...shared, label: 'Hi' } };
`,
      { './shared': `export const shared = { active: true, size: 'large' };` }
    );
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton active label="Hi" size="large" />
      </template>"
    `);
  });

  it('carries the value of an arg that names a local const', async () => {
    const story = await primaryStory(`
const LABEL = 'Hi';
export const Primary = { args: { label: LABEL } };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton label="Hi" />
      </template>"
    `);
  });

  it('carries the value of an arg that names a destructured local const', async () => {
    const story = await primaryStory(`
const defaults = { label: 'Hi', size: 'large' };
const { label } = defaults;
const { label: _, ...rest } = defaults;
export const Primary = { args: { label, ...rest } };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton label="Hi" size="large" />
      </template>"
    `);
    expect(story?.warning).toBeUndefined();
  });

  it('reads an args object the story names instead of writing out', async () => {
    const story = await primaryStory(`
const primaryArgs = { active: true, label: 'Hi' };
export const Primary = { args: primaryArgs };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton active label="Hi" />
      </template>"
    `);
  });

  it('names what it could not read rather than dropping it silently', async () => {
    const story = await primaryStory(`
export const Primary = { args: { ...buildArgs(), label: 'Hi' } };
`);
    expect(story?.snippet).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton label="Hi" />
      </template>"
    `);
    expect(story?.warning).toBe(
      'Incomplete snippet: `...buildArgs()` could not be resolved statically.'
    );
  });

  // The meta spread cannot supply a render here - the story brings its own - but it can still
  // carry args the snippet does not show, so it has to be named.
  it('reports a meta-level spread that may carry args', async () => {
    vol.fromJSON({
      [STORY_PATH]: `
import { h } from 'vue';
import MyButton from './MyButton.vue';

declare function sharedMeta(): object;

export default { component: MyButton, title: 'Example/MyButton', ...sharedMeta() };

export const Primary = {
  args: { label: 'Hi' },
  render: (args) => h(MyButton, { label: args.label }),
};
`,
    });
    const payload = await buildStoryDocsPayload(
      { entry: ENTRY },
      { readDocgen: async (id) => docgen(id) }
    );
    const story = payload?.stories[STORY_ID];
    expect(story?.snippet).toBeDefined();
    expect(story?.warning).toBe(
      'Incomplete snippet: `...sharedMeta()` could not be resolved statically.'
    );
  });
});

// This provider writes the payload's templates, so their holes stand in Vue places.
const vueTemplate = (template: SnippetTemplate) => template as SnippetTemplate<VueHolePlace>;

describe('template', () => {
  const filled = (story: PrintedStoryDoc | undefined, initialArgs: Args, changed: Args) =>
    fillTemplate(
      vueTemplate(story!.template!),
      argChanges({ initialArgs, unmappedArgs: { ...initialArgs, ...changed } }),
      printHole
    );
  const SLOT_CATEGORIES = { ...DOCGEN_CATEGORIES, default: 'slots', header: 'slots' };

  it('wraps each arg the snippet prints in a hole, and adds the args a control adds', async () => {
    const story = await primaryStory(`export const Primary = { args: { label: 'Hi', count: 2 } };`);
    expect(formatTemplate(story!.template!)).toMatchInlineSnapshot(`
      "<script lang="ts" setup>
      import MyButton from './MyButton.vue';
      </script>

      <template>
        <MyButton⟦attr count ~" "⟫ :count="2"⟧⟦attr label ~" "⟫ label="Hi"⟧⟦props * except=["label","count"] separator=" " ~" "⟫⟧ />
      </template>"
    `);
    const initialArgs = { label: 'Hi', count: 2, theme: 'dark' };
    expect(filled(story, initialArgs, { label: 'Go', active: true })).toContain(
      '<MyButton :count="2" label="Go" active />'
    );
  });

  it('declares an arg the snippet hoists with a hole for its value', async () => {
    const story = await primaryStory(`export const Primary = { args: { size: { width: 2 } } };`);
    expect(formatTemplate(story!.template!)).toContain(
      'const size = ⟦value size in="script"⟫{ width: 2 }⟧;'
    );
    expect(filled(story, { size: { width: 2 } }, { size: { tag: '</d>' } })).toContain(
      "const size = { tag: '</d>' };"
    );
  });

  it('keeps an arg written as code while it is unchanged', async () => {
    const story = await primaryStory(
      `export const Primary = { args: { count: 1e3, label: 'Hi' } };`
    );
    expect(filled(story, { count: 1000, label: 'Hi' }, { label: 'Go' })).toContain(
      '<MyButton :count="1e3" label="Go" />'
    );
  });

  it('writes a string no attribute quote holds with the entities Vue decodes', async () => {
    const story = await primaryStory(`export const Primary = { args: { label: 'Hi' } };`);
    expect(filled(story, { label: 'Hi' }, { label: `a & "b" 'c'` })).toContain(
      `<MyButton label="a &amp; &quot;b&quot; 'c'" />`
    );
  });

  it('follows the arg a prop written before the args binding names, which the binding writes over it with', async () => {
    const story = await primaryStory(
      rendered("'Hi'", `<MyButton size="sm" :count="args.label" class="big" v-bind="args" />`)
    );
    expect(story?.snippet).toContain('<MyButton size="sm" count="Hi" class="big" label="Hi" />');
    expect(filled(story, { label: 'Hi' }, { count: 3, size: 'lg', active: true })).toContain(
      '<MyButton size="lg" :count="3" class="big" label="Hi" active />'
    );
    expect(filled(story, { label: 'Hi' }, { class: 'wide' })).toContain(
      '<MyButton size="sm" count="Hi" class="wide" label="Hi" />'
    );
    // The value it reads stays as the story wrote it.
    expect(filled(story, { label: 'Hi' }, { label: 'Go' })).toContain(
      '<MyButton size="sm" count="Hi" class="big" label="Go" />'
    );
  });

  it('gives a prop before the args binding that the snippet leaves out the space before it', async () => {
    const story = await primaryStory(`
export const Primary = {
  args: { label: 'Hi', title: undefined },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: \`<MyButton :title="args.title" v-bind="args" />\` }),
};
`);
    expect(filled(story, { label: 'Hi', title: undefined }, { title: 'Top' })).toContain(
      '<MyButton title="Top" label="Hi" />'
    );
  });

  it('follows a class an `h()` spread of the args writes over, as JavaScript does', async () => {
    const story = await primaryStory(`
export const Primary = {
  args: { label: 'Hi' },
  render: (args) => h(MyButton, { class: 'big', ...args }),
};
`);
    expect(story?.snippet).toContain('<MyButton class="big" label="Hi" />');
    expect(filled(story, { label: 'Hi' }, { class: 'wide' })).toContain(
      '<MyButton class="wide" label="Hi" />'
    );
  });

  it('adds the arg next to a `.prop` binding, which sets a key of its own', async () => {
    const story = await primaryStory(
      rendered("'Hi'", '<MyButton :size.prop="args.label" v-bind="args" />')
    );
    expect(filled(story, { label: 'Hi' }, { label: 'Go', size: 'lg' })).toContain(
      `<MyButton :size.prop="'Go'" label="Go" size="lg" />`
    );
  });

  it('prints a slot a control sets that the story leaves unset as a story that sets it', async () => {
    const story = (args: string) =>
      primaryStory(`export const Primary = { args: { ${args} } };`, undefined, SLOT_CATEGORIES);
    const unset = await story(`label: 'Hi'`);
    expect(filled(unset, { label: 'Hi' }, { header: 'Top', default: 'Body' })).toBe(
      (await story(`label: 'Hi', header: 'Top', default: 'Body'`))?.snippet
    );
    expect(filled(unset, { label: 'Hi' }, { label: 'Go' })).toBe(
      (await story(`label: 'Go'`))?.snippet
    );
    const withDefault = await story(`default: 'Body'`);
    expect(filled(withDefault, { default: 'Body' }, { header: 'Top' })).toBe(
      (await story(`header: 'Top', default: 'Body'`))?.snippet
    );
  });

  describe('a start tag too long for one line', () => {
    const LONG = `label: 'A label long enough to break the tag', size: 'large', count: 2`;
    const longArgs = { label: 'A label long enough to break the tag', size: 'large', count: 2 };
    const story = (args: string) =>
      primaryStory(`export const Primary = { args: { ${args} } };`, undefined, SLOT_CATEGORIES);

    it('puts each attribute on a line of its own', async () => {
      expect((await story(LONG))?.snippet).toContain(
        [
          '  <MyButton',
          '    :count="2"',
          '    label="A label long enough to break the tag"',
          '    size="large"',
          '  />',
        ].join('\n')
      );
    });

    it('drops the line of an attribute a control clears', async () => {
      const { count: _, ...args } = longArgs;
      expect(filled(await story(LONG), longArgs, { ...args, count: undefined })).toContain(
        '<MyButton\n    label="A label long enough to break the tag"\n    size="large"\n  />'
      );
    });

    it('prints an attribute a control adds on a line of its own', async () => {
      expect(filled(await story(LONG), longArgs, { active: true })).toContain(
        '    size="large"\n    active\n  />'
      );
    });

    it('prints an attribute a control adds where the args binding stands', async () => {
      const label = 'A label long enough to break the tag over several lines';
      const story = await primaryStory(
        rendered(`'${label}'`, '<MyButton v-bind="args" data-test="button" />')
      );
      expect(story?.snippet).toContain(
        `<MyButton\n    label="${label}"\n    data-test="button"\n  />`
      );
      expect(filled(story, { label }, { active: true })).toContain(
        `label="${label}"\n    active\n    data-test="button"`
      );
    });

    it('opens the tag for a slot a control sets as a story that sets it', async () => {
      expect(filled(await story(LONG), longArgs, { default: 'Body' })).toBe(
        (await story(`${LONG}, default: 'Body'`))?.snippet
      );
    });
  });

  it('leaves out a slot a control sets where the render passes the args as props', async () => {
    const story = await primaryStory(
      rendered("'Hi'", '<MyButton v-bind="args" />'),
      undefined,
      SLOT_CATEGORIES
    );
    expect(filled(story, { label: 'Hi' }, { header: 'Top' })).toBe(story?.snippet);
  });

  it('follows an arg the template prints nothing for on a line of its own', async () => {
    const story = await primaryStory(`
export const Primary = {
  args: { label: undefined },
  render: (args) => ({
    components: { MyButton },
    setup: () => ({ args }),
    template: \`
      <div>
        <MyButton />
        {{ args.label }}
      </div>\`,
  }),
};
`);
    expect(story?.snippet).toContain('<MyButton />\n\n  </div>');
    expect(filled(story, {}, { label: 'Go' })).toContain('<MyButton />\n    Go\n  </div>');
  });

  it('follows an arg that shares the const of a value its render writes', async () => {
    const story = await primaryStory(`
export const Primary = {
  args: { size: { w: 1 } },
  render: (args) => h('div', [h(MyButton, { size: args.size }), h(MyButton, { size: { w: 1 } })]),
};
`);
    expect(story?.snippet).toContain('<MyButton :size="size" />\n    <MyButton :size="size" />');
    expect(filled(story, { size: { w: 1 } }, { size: { w: 2 } })).toContain(
      '<MyButton :size="{ w: 2 }" />\n    <MyButton :size="size" />'
    );
  });

  it('follows an arg whose value holds what a formatted hole is written with', async () => {
    const story = await primaryStory(`export const Primary = { args: { label: '⟦x⟫y⟧' } };`);
    expect(story?.snippet).toContain('label="⟦x⟫y⟧"');
    expect(filled(story, { label: '⟦x⟫y⟧' }, { label: 'Go' })).toContain('<MyButton label="Go" />');
  });
});

describe('a value a control sets', () => {
  // Each place an arg prints, as the template a story renders `args` with.
  const PLACES: Record<string, { arg: string; template: string; render?: true }> = {
    'an args binding': { arg: 'label', template: '<MyButton v-bind="args" />' },
    'a bound attribute': {
      arg: 'label',
      template: '<MyButton :label="args.label" />',
      render: true,
    },
    'an interpolation': {
      arg: 'label',
      template: '<MyButton>{{ args.label }}</MyButton>',
      render: true,
    },
    'an expression': {
      arg: 'label',
      template: `<MyButton :title="args.label + '!'" />`,
      render: true,
    },
    'a v-model': { arg: 'label', template: '<MyButton v-model="args.label" />', render: true },
    'a slot': { arg: 'default', template: '<MyButton>{{ args.default }}</MyButton>' },
  };
  const CATEGORIES = { ...DOCGEN_CATEGORIES, default: 'slots', modelValue: 'props' };
  // The values the snippet of a story that writes them prints as the filled snippet does.
  const PLAIN: unknown[] = ['Go', 0, 2.5, 1000, true, false];
  const VALUES: unknown[] = [
    ...PLAIN,
    'say "hi"',
    "it's",
    `a "b" 'c'`,
    '{x}',
    'a{',
    '{{ x }}',
    'a}}b',
    '<b>',
    'a & b',
    ' padded ',
    -3,
    null,
    ['a}}b', { c: '&amp;' }],
  ];

  describe.each(Object.entries(PLACES))('in %s', (_place, { arg, template, render }) => {
    const story = (value: unknown) => {
      const label = printValue(value, arg, { quote: "'" });
      return primaryStory(
        render
          ? rendered(label, template)
          : `export const Primary = { args: { ${arg}: ${label} } };`,
        undefined,
        CATEGORIES
      );
    };

    it.each(VALUES.map((value) => [value]))(
      'prints %j as code that renders as the story does',
      async (value) => {
        const go = await story('Go');
        const filled = fillTemplate(
          vueTemplate(go!.template!),
          argChanges({ initialArgs: { [arg]: 'Go' }, unmappedArgs: { [arg]: value } }),
          printHole
        );
        expect(await renderSnippet(filled)).toBe(await renderStory(template, { [arg]: value }));
        if (PLAIN.includes(value)) {
          expect(filled).toBe((await story(value))?.snippet);
        }
      }
    );
  });

  it.each<[string, Args]>([
    [`<MyButton :title="[args.label, '!']" v-bind="args" />`, { title: `a "b" & c` }],
    [`<MyButton :title="args.label" v-bind="args" />`, { title: 'Top', label: 'Go' }],
  ])(
    'prints %s as it renders once a control sets the arg the args bind over it',
    async (template, changed) => {
      const story = await primaryStory(rendered("'Hi'", template), undefined, CATEGORIES);
      const args = { label: 'Hi', ...changed };
      const filled = fillTemplate(
        vueTemplate(story!.template!),
        argChanges({ initialArgs: { label: 'Hi' }, unmappedArgs: args }),
        printHole
      );
      expect(await renderSnippet(filled)).toBe(await renderStory(template, args));
    }
  );
});

function rendered(label: string, template: string) {
  return `
export const Primary = {
  args: { label: ${label} },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: \`${template}\` }),
};
`;
}

// A component that shows the props it gets, and its default slot. A bare `label` is `true`.
const ANY = [Boolean, Number, String, Array, Object, null];
const MyButton = compiled({
  props: { label: ANY, title: ANY, modelValue: ANY },
  template: `<b>{{ JSON.stringify([label, title, modelValue]) }}<slot /></b>`,
});

// The test build of Vue has no template compiler, so a template is compiled here.
function compiled<T extends { template: string }>(component: T) {
  const { code } = compileTemplate({
    source: component.template,
    filename: 'Story.vue',
    id: 'story',
    compilerOptions: { mode: 'function' },
  });
  return { ...component, render: new Function('Vue', code)(Vue) };
}

// The HTML a component renders, but the whitespace at the edges of its text, which the snippet
// writes slot text on lines of its own with.
const renderHtml = async (component: object) =>
  (await renderToString(Vue.createSSRApp(component))).replace(/>\s+|\s+</g, (edge) => edge.trim());

const renderStory = (template: string, args: Args) =>
  renderHtml(compiled({ components: { MyButton }, setup: () => ({ args }), template }));

// A snippet as a component: its script, which imports only `MyButton` and `ref`, runs as the
// `setup` of its template.
function renderSnippet(code: string) {
  const { descriptor } = parse(code);
  const body = (descriptor.scriptSetup?.content ?? '').replace(/^import .*$/gm, '');
  const names = [...body.matchAll(/^const (\w+)/gm)].map(([, name]) => name);
  const setup = new Function(
    'Vue',
    `const { ref } = Vue;\n${body}\nreturn { ${names.join(', ')} };`
  );
  return renderHtml(
    compiled({
      components: { MyButton },
      setup: () => setup(Vue),
      template: descriptor.template!.content,
    })
  );
}

describe('a listener whose value the snippet does not print', () => {
  const EVENTS = { ...DOCGEN_CATEGORIES, click: 'events' };

  it('listens with the arg by its name, which code typed for the story is given', async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = { args: { label: 'Hi', onClick: fn() } };`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toContain('<MyButton label="Hi" @click="onClick" />');
    expect(story?.warning).toContain('`onClick: fn()`');
  });

  it("keeps the template's own listener for the event, in place of the arg's", async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = {
  args: { label: 'Hi', onClick: fn() },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: '<MyButton v-bind="args" @click="console.log" />' }),
};`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toContain('@click="console.log"');
    expect(story?.snippet).not.toContain('@click="onClick"');
  });

  it('leaves it out where another name of the template is the name of the arg', async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = {
  args: { label: 'Hi', onClick: fn() },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: '<div v-for="onClick in [1, 2]"><MyButton v-bind="args" /></div>' }),
};`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toContain('<MyButton label="Hi" />');
    expect(story?.snippet).not.toContain('@click');
  });

  it('does not listen by name for a listener an `h()` tree writes, which is no arg', async () => {
    const story = await primaryStory(
      `import { h } from 'vue';
import { fn } from 'storybook/test';
export const Primary = {
  args: { label: 'Hi' },
  render: (args) => h(MyButton, { label: args.label, onClick: fn() }),
};`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toBeUndefined();
  });

  it('listens on every element that binds the args', async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = {
  args: { label: 'Hi', onClick: fn() },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: '<MyButton v-bind="args" /><MyButton v-bind="args" active />' }),
};`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toContain('<MyButton label="Hi" @click="onClick" />');
    expect(story?.snippet).toContain('<MyButton label="Hi" @click="onClick" active />');
  });

  it('prints no value a template reads from such an arg itself', async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = {
  args: { label: 'Hi', onClick: fn() },
  render: (args) => ({ components: { MyButton }, setup: () => ({ args }), template: '<MyButton :label="args.label" :onClick="args.onClick" />' }),
};`,
      undefined,
      EVENTS
    );
    expect(story?.snippet).toBeUndefined();
  });

  it('leaves out an arg whose name no template can say', async () => {
    const story = await primaryStory(
      `import { fn } from 'storybook/test';
export const Primary = { args: { label: 'Hi', 'onUpdate:label': fn() } };`,
      undefined,
      { ...DOCGEN_CATEGORIES, 'update:label': 'events' }
    );
    expect(story?.snippet).toContain('<MyButton v-model:label="label" />');
    expect(story?.snippet).not.toContain('onUpdate:label');
  });
});

describe('a meta without a component', () => {
  const storyOf = async (story: string) => {
    vol.fromJSON({
      [STORY_PATH]: `const meta = { title: 'Example/Typography' };\nexport default meta;\n${story}`,
    });
    const payload = await buildStoryDocsPayload(
      { entry: ENTRY },
      { readDocgen: async () => undefined }
    );
    return payload?.stories[STORY_ID];
  };

  it("shows a story's own template", async () => {
    const story = await storyOf(
      'export const Primary = { render: () => ({ template: \'<h1 class="big">Title</h1>\' }) };'
    );

    expect(story?.snippet).toContain('<h1 class="big">Title</h1>');
    expect(story?.markupRange).toBeDefined();
  });

  it('shows nothing for a story the default render draws, which has no component to draw', async () => {
    const story = await storyOf("export const Primary = { args: { label: 'Hi' } };");

    expect(story?.snippet).toBeUndefined();
    expect(story?.warning).toBe(
      'No static snippet: the meta names no `component` for the story to draw.'
    );
  });

  it('shows nothing for a meta whose component is no plain name', async () => {
    vol.fromJSON({
      [STORY_PATH]: `import * as UI from './ui';
const meta = { title: 'Example/Typography', component: UI.Button };
export default meta;
export const Primary = { render: () => ({ template: '<h1>Title</h1>' }) };`,
    });
    const payload = await buildStoryDocsPayload(
      { entry: ENTRY },
      { readDocgen: async () => undefined }
    );

    expect(payload?.stories[STORY_ID]?.snippet).toBeUndefined();
  });
});

describe('a story that makes components of its own', () => {
  it('shows the template of a render that makes them before it returns, without importing them', async () => {
    const story = await primaryStory(`
const make = () => [{}, {}];
export const Primary = {
  render: () => {
    const [DefineLine, Line] = make();
    function shout() {}
    shout();
    return {
      components: { MyButton, DefineLine, Line },
      template: '<DefineLine><MyButton label="Hi" /></DefineLine><Line />',
    };
  },
};
`);

    expect(story?.snippet).toContain('<DefineLine><MyButton label="Hi" /></DefineLine><Line />');
    expect(story?.snippet).toContain("import MyButton from './MyButton.vue';");
    expect(story?.markupRange).toBeDefined();
    expect(story?.warning).toBe(
      'Incomplete snippet: the `render` function runs statements before it returns its template. ' +
        'It does not import `DefineLine`, `Line`, which the story makes.'
    );
  });

  it('says once that its snippet is incomplete, with every reason', async () => {
    const story = await primaryStory(`
const make = () => true;
export const Primary = {
  args: { label: 'Hi', primary: make() },
  render: () => {
    const Line = {};
    return { components: { MyButton, Line }, template: '<Line />' };
  },
};
`);

    expect(story?.warning).toBe(
      'Incomplete snippet: `primary: make()`, `make` could not be resolved statically. ' +
        'The `render` function runs statements before it returns its template. ' +
        'It does not import `Line`, which the story makes.'
    );
  });

  it('shows nothing for such a render that draws an `h()` tree', async () => {
    const story = await primaryStory(`
import { h } from 'vue';
export const Primary = {
  args: { label: 'Hi' },
  render: (args) => {
    args.label = 'Bye';
    return { setup: () => () => h(MyButton, args) };
  },
};
`);

    expect(story?.snippet).toBeUndefined();
  });

  it('shows nothing for a render that may return another object first', async () => {
    const story = await primaryStory(`
export const Primary = {
  render: () => {
    const Line = {};
    if (Math.random() > 1) return { template: '<p>Other</p>' };
    return { components: { MyButton, Line }, template: '<Line />' };
  },
};
`);

    expect(story?.snippet).toBeUndefined();
  });

  it('shows the template of such a render that hands its args on under another name', async () => {
    // The code is the template's own text, and the story still runs its setup to give it `p`.
    const story = await primaryStory(`
export const Primary = {
  args: { label: 'Hi' },
  render: (args) => {
    const Line = {};
    return { components: { MyButton, Line }, setup: () => ({ p: args }), template: '<Line v-bind="p" />' };
  },
};
`);

    expect(story?.snippet).toContain('<Line v-bind="p" />');
    expect(story?.warning).toMatch(/^Incomplete snippet: /);
  });

  it('shows nothing for such a render whose template names the args', async () => {
    const story = await primaryStory(`
export const Primary = {
  args: { label: 'Hi' },
  render: (args) => {
    const Line = {};
    return { components: { MyButton, Line }, setup: () => ({ args }), template: '<Line v-bind="args" />' };
  },
};
`);

    expect(story?.snippet).toBeUndefined();
  });
});
