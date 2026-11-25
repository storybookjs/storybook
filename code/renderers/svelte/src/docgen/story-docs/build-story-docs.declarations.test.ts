// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'pathe';
import { vol } from 'memfs';

import { buildStoryDocsPayload } from './build-story-docs.ts';
import { entry, readStoryFilesFromMemory } from './story-docs.test-helpers.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('../component-docgen/resolve-component/resolve-component.ts', { spy: true });

beforeEach(readStoryFilesFromMemory);

afterEach(() => vi.restoreAllMocks());

describe('the story-file declarations a snippet copies', () => {
  const snippetOf = async (source: string) => {
    vol.fromJSON({ [entry.importPath]: source });
    const payload = await buildStoryDocsPayload({ entry });
    return payload?.stories['example--default'];
  };

  it('copies a constant the args read', async () => {
    const story = await snippetOf(`import Viewer from './Viewer.svelte';
const lines = ['a', 'b', 'c'];
export default { title: 'Example', component: Viewer };
export const Default = { args: { count: lines.length } };`);
    expect(story?.snippet).toContain("const lines = ['a', 'b', 'c'];");
    expect(story?.warning).toBeUndefined();
  });

  it('copies state only an event handler changes', async () => {
    const story = await snippetOf(`import Counter from './Counter.svelte';
let count = 0;
function increment() {
  count += 1;
}
export default { title: 'Example', component: Counter };
export const Default = { args: { count, onclick: increment } };`);
    expect(story?.snippet).toContain('let count = 0;');
    expect(story?.warning).toBeUndefined();
  });

  it.each([
    ['a global it shares a name with', '', 'let history = [1];\n    history.push(2);'],
    ['the module script', 'const items = [1, 2, 3];', 'let items = [9];\n    items.push(10);'],
    [
      'a store it sets',
      "import { writable } from 'svelte/store';\n    const items = writable(0);",
      '$items = 5;',
    ],
    ['a module value it changes', "let items = ['a'];", "items.push('b');"],
    [
      'a module store it sets',
      "import { writable } from 'svelte/store';\n    const items = writable(0);",
      'items.set(5);',
    ],
    [
      'a store member it sets',
      "import { writable } from 'svelte/store';\n    const items = writable({ name: 'a' });",
      "$items.name = 'b';",
    ],
  ])(
    'names a value the instance script changes instead of reading %s',
    async (_what, module, instance) => {
      const svelteEntry = { ...entry, importPath: resolve('input.stories.svelte') };
      const name = instance.includes('history') ? 'history' : 'items';
      vol.fromJSON({
        [svelteEntry.importPath]: `<script module>
    import { defineMeta } from '@storybook/svelte';
    import List from './List.svelte';
    ${module}
    const { Story } = defineMeta({ title: 'Example', component: List });
  </script>
  <script>
    ${instance}
  </script>
  <Story name="Default" asChild><List items={${name}} /></Story>`,
      });
      const story = (await buildStoryDocsPayload({ entry: svelteEntry }))?.stories[
        'example--default'
      ];
      expect(story?.snippet).not.toMatch(/const items = \[1, 2, 3\]|writable\(|let items/);
      expect(story?.warning).toContain(`\`${name}\``);
    }
  );

  it('copies instance state a lifecycle hook sets', async () => {
    const svelteEntry = { ...entry, importPath: resolve('input.stories.svelte') };
    vol.fromJSON({
      [svelteEntry.importPath]: `<script module>
    import { defineMeta } from '@storybook/svelte';
    import List from './List.svelte';
    const { Story } = defineMeta({ title: 'Example', component: List });
  </script>
  <script>
    import { onMount } from 'svelte';
    let items = $state([]);
    onMount(() => {
      items = [1, 2];
    });
  </script>
  <Story name="Default" asChild><List {items} /></Story>`,
    });
    const story = (await buildStoryDocsPayload({ entry: svelteEntry }))?.stories[
      'example--default'
    ];
    expect(story?.snippet).toContain('let items = $state([]);');
  });

  it.each([
    ['module', 'const items = [1];\n    items.push(2);', ''],
    ['instance', '', 'const items = [1];\n    items.push(2);'],
  ])(
    'names a value the %s script of a Svelte story file changes',
    async (_where, module, instance) => {
      const svelteEntry = { ...entry, importPath: resolve('input.stories.svelte') };
      vol.fromJSON({
        [svelteEntry.importPath]: `<script module>
    import { defineMeta } from '@storybook/svelte';
    import List from './List.svelte';
    ${module}
    const { Story } = defineMeta({ title: 'Example', component: List });
  </script>
  <script>
    ${instance}
  </script>
  <Story name="Default" asChild><List {items} /></Story>`,
      });
      const story = (await buildStoryDocsPayload({ entry: svelteEntry }))?.stories[
        'example--default'
      ];
      expect(story?.snippet).not.toContain('const items = [1];');
      expect(story?.warning).toContain('`items`');
    }
  );

  it.each([
    [
      'a function the story file gives a property',
      "function format(v) {\n  return format.prefix + v;\n}\nformat.prefix = 'x';",
      'format',
    ],
    [
      'a class the story file changes',
      'class Registry {\n  static items = [1];\n}\nRegistry.items.push(2);',
      'Registry',
    ],
  ])('names %s instead of copying it', async (_what, declaration, name) => {
    const story = await snippetOf(`import Viewer from './Viewer.svelte';
${declaration}
export default { title: 'Example', component: Viewer };
export const Default = { args: { value: ${name} } };`);
    expect(story?.snippet).not.toContain(declaration.split('\n')[0]);
    expect(story?.warning).toContain(`\`${name}\``);
  });

  it.each([
    ['changes with a method', "const lines = ['a'];\nlines.push('b');"],
    ['assigns again', "let lines = ['a'];\nlines = ['a', 'b'];"],
  ])('names a variable the story file %s instead of copying it', async (_how, declaration) => {
    const story = await snippetOf(`import Viewer from './Viewer.svelte';
${declaration}
export default { title: 'Example', component: Viewer };
export const Default = { args: { count: lines.length } };`);
    expect(story?.snippet).not.toContain("['a']");
    expect(story?.warning).toContain('`lines`');
  });

  const svelteStory = async (module: string, instance: string, markup: string) => {
    const svelteEntry = { ...entry, importPath: resolve('input.stories.svelte') };
    vol.fromJSON({
      [svelteEntry.importPath]: `<script module>
    import { defineMeta } from '@storybook/svelte';
    import List from './List.svelte';
    ${module}
    const { Story } = defineMeta({ title: 'Example', component: List });
  </script>
  <script>
    ${instance}
  </script>
  ${markup}`,
    });
    return (await buildStoryDocsPayload({ entry: svelteEntry }))?.stories['example--default'];
  };

  it('names an arg the instance script changes instead of printing its first value', async () => {
    const story = await svelteStory(
      "const items = ['a'];",
      "items.push('b');",
      '<Story name="Default" args={{ items }} />'
    );
    expect(story?.snippet).not.toContain("['a']");
    expect(story?.warning).toContain('`items`');
  });

  it.each([
    ['in a callback it runs', "[1].forEach(() => items.push('b'));"],
    ['in a function it calls', "function seed() {\n      items.push('b');\n    }\n    seed();"],
    ['with Object.assign', "Object.assign(items, { 0: 'z' });"],
    ['through an alias', "const alias = items;\n    alias.push('b');"],
    ['by deleting a member', 'delete items[0];'],
  ])('names a module value the instance script changes %s', async (_how, instance) => {
    const story = await svelteStory(
      "let items = ['a'];",
      instance,
      '<Story name="Default" asChild><List {items} /></Story>'
    );
    expect(story?.snippet).not.toContain("let items = ['a'];");
    expect(story?.warning).toContain(
      'The story file changes `items` while it loads, so it is not declared.'
    );
  });

  it('names a module value a module function the instance script calls changes', async () => {
    const story = await svelteStory(
      'let count = 0;\n    function init() {\n      count = 5;\n    }',
      'init();',
      '<Story name="Default" asChild><List items={count} /></Story>'
    );
    expect(story?.snippet).not.toContain('let count = 0;');
    expect(story?.warning).toContain('`count`');
  });

  it.each([
    ['an inline handler', 'args: { count, onclick: () => {\n    count += 1;\n  } }'],
    ['a play function', 'args: { count },\n  play: () => {\n    count = 2;\n  }'],
  ])('copies state only %s of a CSF story changes', async (_what, story) => {
    const doc = await snippetOf(`import Counter from './Counter.svelte';
let count = 0;
export default { title: 'Example', component: Counter };
export const Default = { ${story} };`);
    expect(doc?.snippet).toContain('let count = 0;');
    expect(doc?.warning).toBeUndefined();
  });

  it('copies state only a handler of a meta the file exports by name changes', async () => {
    const doc = await snippetOf(`import Counter from './Counter.svelte';
let count = 0;
const meta = { title: 'Example', component: Counter, args: { onclick: () => { count += 1; } } };
export default meta;
export const Default = { args: { count } };`);
    expect(doc?.snippet).toContain('let count = 0;');
    expect(doc?.warning).toBeUndefined();
  });

  it.each([
    ['in onMount', "import { onMount } from 'svelte';\n    onMount(() => items.push('b'));"],
    [
      'through a module function onMount keeps',
      "import { onMount } from 'svelte';\n    onMount(track);",
    ],
  ])('copies a module value the instance script changes only %s', async (_how, instance) => {
    const story = await svelteStory(
      "let items = ['a'];\n    function track() {\n      items.push('b');\n    }",
      instance,
      '<Story name="Default" asChild><List {items} /></Story>'
    );
    expect(story?.snippet).toContain("let items = ['a'];");
    expect(story?.warning).toBeUndefined();
  });

  it.each([
    ['as the args', '<Story name="Default" args={sharedArgs} />'],
    ['spread into the args', '<Story name="Default" args={{ ...sharedArgs }} />'],
  ])('reads no args object the instance script changes, given %s', async (_how, markup) => {
    const story = await svelteStory(
      'const sharedArgs = { items: [0] };',
      'sharedArgs.items = [5];',
      markup
    );
    expect(story?.snippet ?? '').not.toContain('[0]');
    expect(story?.warning).toBeDefined();
  });

  it('keeps a module helper when the instance script sets a store of its own', async () => {
    const story = await svelteStory(
      "const label = 'Total';\n    const format = (n) => `${label}: ${n}`;",
      "import { writable } from 'svelte/store';\n    const label = writable('a');\n    $label = 'b';",
      '<Story name="Default" asChild><List items={[format(1)]} /></Story>'
    );
    expect(story?.snippet).toContain("const label = 'Total';");
  });

  it('names a module value a module function named like a spy changes for the instance script', async () => {
    const story = await svelteStory(
      "let items = ['a'];\n    function fn(cb) {\n      cb();\n    }",
      "fn(() => items.push('b'));",
      '<Story name="Default" asChild><List {items} /></Story>'
    );
    expect(story?.snippet).not.toContain("let items = ['a'];");
    expect(story?.warning).toContain('`items`');
  });

  it('warns once about a name the story file changes', async () => {
    const story = await svelteStory(
      "const items = ['a'];",
      "items.push('b');",
      '<Story name="Default" asChild><List {items} /></Story>'
    );
    expect(story?.warning?.match(/`items`/g)).toHaveLength(1);
  });

  it('copies instance state a spy the module script imports keeps', async () => {
    const story = await svelteStory(
      "import { fn } from 'storybook/test';",
      'let count = $state(0);\n    const handle = fn(() => {\n      count++;\n    });',
      '<Story name="Default" asChild><List items={[count]} onclick={handle} /></Story>'
    );
    expect(story?.snippet).toContain('let count = $state(0);');
    expect(story?.warning).toBeUndefined();
  });

  it('copies instance state the implementation of a spy changes', async () => {
    const story = await svelteStory(
      "import { fn } from 'storybook/test';",
      'let count = $state(0);\n    const handle = fn().mockImplementation(() => count++);',
      '<Story name="Default" asChild><List items={[count]} onclick={handle} /></Story>'
    );
    expect(story?.snippet).toContain('let count = $state(0);');
    expect(story?.warning).toBeUndefined();
  });

  it('copies module state a function wrapped in a spy of the instance script changes', async () => {
    const story = await svelteStory(
      "import { fn } from 'storybook/test';\n    let count = 0;\n    function bump() {\n      count++;\n    }",
      'const handle = fn(bump);',
      '<Story name="Default" asChild><List items={[count]} onclick={handle} /></Story>'
    );
    expect(story?.snippet).toContain('let count = 0;');
    expect(story?.warning).toBeUndefined();
  });
});
