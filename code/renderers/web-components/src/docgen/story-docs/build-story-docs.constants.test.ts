import { afterEach, describe, expect, it } from 'vitest';

import { firstStory, removeFixtures } from './story-docs.test-helpers.ts';

afterEach(removeFixtures);

describe('args that read story-file constants', () => {
  it('prints the values args work out from the constants they read', async () => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const heading = \`<\${lines.join('|')}>\`;
export default { component: 'test-element' };
export const Primary = { args: { heading, count: lines.length * 2, label: lines[0].toUpperCase() } };
`);
    expect(story).toMatchInlineSnapshot(`
      {
        "id": "example-testelement--primary",
        "name": "Primary",
        "snippet": "<test-element heading="&lt;a|b|c>" count="6" label="A"></test-element>",
      }
    `);
  });

  it('works out a value read through another constant', async () => {
    const story = await firstStory(`
const a = 'x';
const b = \`\${a}!\`;
export default { component: 'test-element' };
export const Primary = { args: { count: b.length } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toBeUndefined();
  });

  it('works out a long chain of constants once each', async () => {
    const chain = Array.from({ length: 40 }, (_, index) =>
      index === 0 ? "const s0 = 'ab';" : `const s${index} = s${index - 1} + s${index - 1}[0];`
    ).join('\n');
    const story = await firstStory(`
${chain}
export default { component: 'test-element' };
export const Primary = { args: { count: s39.length } };
`);
    expect(story.snippet).toBe('<test-element count="41"></test-element>');
  });

  it.each([
    ['(lines.length - 1) * 2', 'label="4"'],
    ['lines?.length', 'label="3"'],
    ['lines.length % 2', 'label="1"'],
    ['lines.length / 2', 'label="1.5"'],
    ['lines.length >= 3', 'label'],
    ['lines[0] === "a"', 'label'],
    ['lines.at(-1)', 'label="c"'],
    ['lines.join("").padStart(5, ".")', 'label="..abc"'],
    ['sizes.sm + lines.length', 'label="4"'],
  ])('works out %s', async (value, printed) => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const sizes = { sm: 1 };
export default { component: 'test-element' };
export const Primary = { args: { label: ${value} } };
`);
    expect(story.snippet).toBe(`<test-element ${printed}></test-element>`);
    expect(story.warning).toBeUndefined();
  });

  it.each([
    'lines[5]',
    'sizes.lg',
    'lines.length.toFixed(1)',
    'lines + sizes',
    'lines.map(String)',
  ])('leaves out %s, which it cannot work out', async (value) => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const sizes = { sm: 1 };
export default { component: 'test-element' };
export const Primary = { args: { label: ${value}, count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain(value);
  });

  it('names no constant an arg without an attribute reads', async () => {
    const story = await firstStory(`
const lines = ['a', 'b'];
export default { component: 'test-element' };
export const Primary = { args: { items: lines.slice(1), count: 2 } };
`);
    expect(story.warning).toBe('Incomplete snippet: properties without an attribute: `items`.');
  });

  it('prints the values a render reads from constants', async () => {
    const story = await firstStory(`
import { html } from 'lit';
const lines = ['a', 'b', 'c'];
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length },
  render: (args) => html\`<test-element count=\${args.count}></test-element>\`,
};
`);
    expect(story.snippet).toBe('html`<test-element count=${3}></test-element>`');
    expect(story.warning).toBeUndefined();
  });

  it('prints a render whose args include a method and a value it prints as written', async () => {
    const story = await firstStory(`
import { html } from 'lit';
export default { component: 'test-element' };
export const Primary = {
  args: { onClick() { console.log('('); }, label: format('a') },
  render: (args) => html\`<test-element label=\${args.label}></test-element>\`,
};
`);
    expect(story.snippet).toBe("html`<test-element label=${format('a')}></test-element>`");
  });

  it('works out a String.raw template that reads a constant', async () => {
    const story = await firstStory(`
const n = 2;
export default { component: 'test-element' };
export const Primary = { args: { label: String.raw\`\\d{\${n}}\` } };
`);
    expect(story.snippet).toBe('<test-element label="\\d{2}"></test-element>');
    expect(story.warning).toBeUndefined();
  });

  it('names no constant a listener only spells as a key or in a string', async () => {
    const story = await firstStory(`
const lines = ['a'];
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length, onShapeChange: (event) => console.log({ lines: event.detail }, 'lines') },
};
`);
    expect(story.snippet).toContain('count="1"');
    expect(story.warning).toBeUndefined();
  });

  it('leaves out a number an array cannot print', async () => {
    const story = await firstStory(`
const done = 0;
const total = 0;
export default { component: 'test-element' };
export const Primary = { args: { label: [done / total, 1 / total], count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain('done / total');
  });

  it('names a constant a render prints as written', async () => {
    const story = await firstStory(`
import { html } from 'lit';
const lines = ['a'];
lines.push('b');
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length },
  render: (args) => html\`<test-element count=\${args.count}></test-element>\`,
};
`);
    expect(story.snippet).toBe('html`<test-element count=${lines.length}></test-element>`');
    expect(story.warning).toContain('`lines`');
  });

  it('leaves out a value working it out throws for', async () => {
    const story = await firstStory(`
const lines = ['a'];
export default { component: 'test-element' };
export const Primary = { args: { label: lines[0].repeat(-1), count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain('lines[0].repeat(-1)');
  });

  it('works out a value that reads no constant, as one that reads one', async () => {
    const story = await firstStory(`
const lines = ['a'];
export default { component: 'test-element' };
export const Primary = { args: { label: 'abc'.length, count: 'abc'.length + lines.length } };
`);
    expect(story.snippet).toBe('<test-element label="3" count="4"></test-element>');
    expect(story.warning).toBeUndefined();
  });

  it('reads no constant into a value from another module', async () => {
    const story = await firstStory(
      `
import { shared } from './shared';
const lines = ['a', 'b'];
export default { component: 'test-element' };
export const Primary = { args: { count: lines.length, ...shared } };
`,
      {
        files: {
          'shared.ts': `const lines = ['x'];\nexport const shared = { label: lines.length };`,
        },
      }
    );
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
  });

  it('keeps naming a constant a printed listener reads', async () => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
export default { component: 'test-element' };
export const Primary = { args: { count: lines.length, onShapeChange: () => console.log(lines) } };
`);
    expect(story.snippet).toContain('count="3"');
    expect(story.warning).toContain('`lines`');
  });

  it('names an arg that reads a constant the story file changes', async () => {
    const story = await firstStory(`
const lines = ['a'];
lines.push('b');
export default { component: 'test-element' };
export const Primary = { args: { label: 'Hi', count: lines.length } };
`);
    expect(story).toMatchInlineSnapshot(`
      {
        "id": "example-testelement--primary",
        "name": "Primary",
        "snippet": "<test-element label="Hi"></test-element>",
        "warning": "Incomplete snippet: \`lines\`, \`lines.length\` could not be resolved statically.",
      }
    `);
  });
});
