import type { RenderFromCode } from 'storybook/internal/types';

/*
! DO NOT change this TypedMarkup import to a relative path: Svelte compiles it with the project's
! components, as it does PreviewRender.
*/
import TypedMarkup from '@storybook/svelte/internal/TypedMarkup.svelte';
import { isMockFunction } from 'storybook/test';
import { compile, parse } from 'svelte/compiler';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Svelte ships no types for the runtime that its compiler's output calls.
import * as $ from 'svelte/internal/client';

import type { SvelteRenderer } from './types.ts';

// A spy that typed markup gives a prop of a component, `onclick={fn()}`, is named after the prop,
// as the spy of an arg is named after the arg, so the Actions panel logs its calls. A spy with a
// name keeps it. What hangs on the component, such as `Tabs.Panel`, hangs on the wrapper too.
const namingSpies = (component: (...args: unknown[]) => unknown) =>
  Object.assign((anchor: unknown, props: unknown, ...rest: unknown[]) => {
    // A getter, as Svelte writes a prop of reactive code, is not read: it can give another value.
    for (const [prop, { value }] of Object.entries(
      Object.getOwnPropertyDescriptors(props && typeof props === 'object' ? props : {})
    )) {
      if (isMockFunction(value) && value.getMockName() === 'vi.fn()') {
        value.mockName(prop);
      }
    }
    return component(anchor, props, ...rest);
  }, component);

// Each value the markup writes out, an attribute's or a text's, is read from here, so an edit that
// changes only values draws the markup it has already drawn with other values (see `holesOf`).
const HOLES = '__sbHoles';

type Node = { type: string; start: number; end: number; [key: string]: any };

// The props a component is given as values, which its tag spreads.
class Props {
  constructor(readonly record: Record<string, unknown>) {}
}
const NOT_A_VALUE = Symbol('not a value');

// The value of an expression that is a value written out, such as `3`, `false`, `'sm'` or `{ a: 1 }`.
function valueOf(node: Node): unknown {
  switch (node.type) {
    case 'Literal':
      return node.regex || typeof node.value === 'bigint' ? NOT_A_VALUE : node.value;
    case 'TemplateLiteral':
      return node.expressions.length === 0 ? node.quasis[0].value.cooked : NOT_A_VALUE;
    case 'UnaryExpression': {
      const value = node.operator === '-' ? valueOf(node.argument) : NOT_A_VALUE;
      return typeof value === 'number' ? -value : NOT_A_VALUE;
    }
    case 'ArrayExpression': {
      const values = node.elements.map((element: Node | null) =>
        element ? valueOf(element) : NOT_A_VALUE
      );
      return values.includes(NOT_A_VALUE) ? NOT_A_VALUE : values;
    }
    case 'ObjectExpression': {
      const entries = node.properties.map((property: Node) =>
        property.type === 'Property' &&
        !property.computed &&
        property.kind === 'init' &&
        (property.key.name ?? property.key.value) !== '__proto__'
          ? [property.key.name ?? property.key.value, valueOf(property.value)]
          : [undefined, NOT_A_VALUE]
      );
      return entries.some(([, value]: [unknown, unknown]) => value === NOT_A_VALUE)
        ? NOT_A_VALUE
        : Object.fromEntries(entries);
    }
    default:
      return NOT_A_VALUE;
  }
}

/**
 * The markup with each value it writes out read from a hole instead, and those values. Two edits
 * that differ only in values compile to the same component, which draws on with the new values.
 *
 * A value is a text, without the whitespace around it that Svelte trims; an attribute's text; or an
 * attribute or `{…}` that is only a value written out. A text that holds an entity stays as it is.
 * The attributes of a component that are a string, a number or a boolean are its props, one hole
 * for them all, so adding, removing or renaming one is a change of values too.
 */
function holesOf(code: string) {
  let root: { fragment: Node };
  try {
    // The script that follows, as when it is compiled, lets an expression be TypeScript.
    root = parse(`${code}\n<script lang="ts"></script>`, { modern: true }) as unknown as {
      fragment: Node;
    };
  } catch {
    return undefined;
  }
  // What the skeleton writes for a part of the code, by the hole it reads, if it reads one.
  const edits: { start: number; end: number; write: (read: string) => string; hole?: unknown }[] =
    [];
  const hole = (
    start: number,
    end: number,
    value: unknown,
    write = (read: string) => `{${read}}`
  ) => edits.push({ start, end, write, hole: value });
  const text = (node: Node, verbatim: boolean) => {
    if (node.raw.includes('&') || !node.raw.trim()) {
      return;
    }
    const lead = verbatim ? 0 : node.raw.length - node.raw.trimStart().length;
    const trail = verbatim ? 0 : node.raw.length - node.raw.trimEnd().length;
    hole(node.start + lead, node.end - trail, node.raw.slice(lead, node.raw.length - trail));
  };
  // The value an attribute writes out, if it is one: its text, its bare `true` or `{…}` of a value.
  const valueOfAttribute = ({ value }: Node) =>
    value === true
      ? true
      : Array.isArray(value)
        ? value.length === 1 && value[0].type === 'Text'
          ? value[0].data
          : NOT_A_VALUE
        : valueOf(value.expression);

  const walk = (node: Node, verbatim = false): void => {
    if (node.type === 'Text') {
      return text(node, verbatim);
    }
    if (node.type === 'ExpressionTag') {
      const value = valueOf(node.expression);
      return void (
        value !== NOT_A_VALUE &&
        hole(node.expression.start, node.expression.end, value, (read) => read)
      );
    }
    if (/^(script|style|svelte:options)$/.test(node.name)) {
      return;
    }
    const attributes: Node[] = node.attributes ?? [];
    const spread = attributes.findLastIndex((attribute) => attribute.type !== 'Attribute');
    const props: Record<string, unknown> = {};
    attributes.forEach((attribute, index) => {
      // Svelte wants some attributes written out, such as an input's `type` when it binds a value,
      // and says so of others, such as `onclick="…"`. An element writes `value`, `checked` and
      // `selected` out as its default, which a written `min` or `max` of a range comes before.
      if (
        attribute.type !== 'Attribute' ||
        /^(slot|this)$/.test(attribute.name) ||
        (node.name.startsWith('svelte:') && node.name !== 'svelte:element') ||
        (node.type === 'RegularElement' &&
          /^(type|contenteditable|xmlns|value|checked|selected|on.*)$/.test(attribute.name))
      ) {
        return;
      }
      const value = valueOfAttribute(attribute);
      // A prop that no spread or other attribute comes after, or has its name, can move into one.
      if (
        node.type === 'Component' &&
        index > spread &&
        (value === null || /^(string|number|boolean)$/.test(typeof value)) &&
        attributes.filter(({ name }) => name === attribute.name).length === 1
      ) {
        props[attribute.name] = value;
        return edits.push({ start: attribute.start, end: attribute.end, write: () => '' });
      }
      const { value: written } = attribute;
      if (written === true) {
        // An element writes a bare attribute out as `""`, and the value `true` as `"true"`.
      } else if (!Array.isArray(written)) {
        walk(written);
      } else if (value !== NOT_A_VALUE) {
        const [only] = written;
        const quoted = `'"`.includes(code[only.start - 1] ?? '');
        hole(only.start - (quoted ? 1 : 0), only.end + (quoted ? 1 : 0), value);
      } else {
        written.forEach((part: Node) =>
          part.type === 'Text' ? hole(part.start, part.end, part.data) : walk(part)
        );
      }
    });
    if (node.type === 'Component') {
      const at = spread < 0 ? node.start + 1 + node.name.length : attributes[spread].end;
      hole(at, at, new Props(props), (read) => ` {...${read}}`);
    }
    const inside = verbatim || /^(pre|textarea)$/.test(node.name ?? '');
    // The markup a node holds, whether an element's, a block's or a branch of it.
    for (const key of [
      'fragment',
      'consequent',
      'alternate',
      'body',
      'fallback',
      'pending',
      'then',
      'catch',
    ]) {
      node[key]?.nodes?.forEach((child: Node) => walk(child, inside));
    }
  };
  root.fragment.nodes.forEach((node: Node) => walk(node));

  // The holes are numbered as they stand in the code.
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  const values: unknown[] = [];
  const reads = edits.map((edit) =>
    'hole' in edit ? `${HOLES}[${values.push(edit.hole) - 1}]` : ''
  );
  let skeleton = code;
  for (let index = edits.length - 1; index >= 0; index--) {
    const { start, end, write } = edits[index];
    skeleton = skeleton.slice(0, start) + write(reads[index]) + skeleton.slice(end);
  }
  return { skeleton, values };
}

const COMPILER_IMPORTS = /^(?:import (?:\* as \$ from )?['"]svelte\/internal\/[\w/-]+['"];\n)+/;
const DEFAULT_EXPORT = /^([\s\S]*\n)export default function (\w+)/;

// Typed markup is what stands under `<script>` in a Svelte component. It can read `args`, the
// story's args, and the names the story's file hands out.
// The script stands after the markup, so the compiler's positions are those of the markup.
const compileMarkup = (code: string, script: string) =>
  compile(`${code}\n<script lang="ts">${script}\nlet { args, ${HOLES} } = $props();</script>`, {
    generate: 'client',
    dev: false,
    runes: true,
    css: 'injected',
    discloseVersion: false,
  }).js;

// A script that typed markup cannot have, such as one of Svelte's legacy mode, is left out, as
// markup that reads none of it works. Whether it can is asked of the script alone, once, so an
// error is always that of the markup with the script it is compiled with.
const usableScripts = new Map<string, string>();
const usable = (script: string) => {
  if (!usableScripts.has(script)) {
    let compiled = script;
    try {
      compileMarkup('', script);
    } catch {
      compiled = '';
    }
    usableScripts.set(script, compiled);
  }
  return usableScripts.get(script)!;
};

// The same value, or a namespace the story file hands out anew each time, `{ Root, Item }` of
// `import * as Accordion`, with the same members.
const same = (a: unknown, b: unknown) =>
  a === b ||
  (Object.getPrototypeOf(a ?? 0) === Object.prototype &&
    Object.getPrototypeOf(b ?? 0) === Object.prototype &&
    Object.keys(a as object).length === Object.keys(b as object).length &&
    Object.entries(a as object).every(([key, value]) => (b as any)[key] === value));

// The components drawn last, by what the markup compiles to and the names it reads, and the values of those. Markup that
// differs only where Svelte reads no difference, such as the spaces between attributes, is one.
const compiled = new Map<string, { scope: unknown[]; Markup: SvelteRenderer['component'] }[]>();

export const renderFromCode = ((code, { scope: { __instanceScript = '', ...scope }, onError }) => {
  // The markup is compiled with the instance script of its file, so it reads and binds what that
  // declares.
  const script = usable(String(__instanceScript));
  const names = Object.keys(scope).filter((name) => name !== '$');
  const given = names.map((name) => scope[name]);
  // The names the markup writes as a tag: a component's starts with a capital.
  const tags = new Set(code.match(/(?<=<)[A-Z][\w$]*/g));

  const componentOf = (markup: string) => {
    const { code: js } = compileMarkup(markup, script);
    const key = [js, ...names].join('\0');
    // Stories of two files, side by side on a page, can have the same markup.
    const known = compiled.get(key) ?? [];
    compiled.delete(key);
    compiled.set(key, known);
    const drawn = known.find(({ scope }) =>
      scope.every((value, index) => same(value, given[index]))
    );
    if (drawn) {
      return drawn.Markup;
    }
    // The compiled module is run as a function: its `$` has to be the runtime the preview's own
    // components run on, and no module in the browser can import that by name.
    const [, , componentName] = js.match(DEFAULT_EXPORT) ?? [];
    const body = js.replace(DEFAULT_EXPORT, '$1function $2').replace(COMPILER_IMPORTS, '');
    // The module stands in a block, so what it declares at its top can have a name of the story file.
    const Markup: SvelteRenderer['component'] = new Function(
      '$',
      ...names,
      `'use strict';\n{\n${body}\nreturn ${componentName};\n}`
    )(
      $,
      ...names.map((name, index) =>
        tags.has(name) && typeof given[index] === 'function'
          ? namingSpies(given[index] as (...args: unknown[]) => unknown)
          : given[index]
      )
    );
    known.push({ scope: given, Markup });
    // Each key typed makes one, so a story on the page edited a while ago keeps its own.
    if (compiled.size > 100) {
      compiled.delete(compiled.keys().next().value!);
    }
    return Markup;
  };

  // An edit that changes only values draws the component already drawn, so what it holds stays:
  // its state, its children's, the focus and where it is scrolled to. Markup that cannot be read
  // from holes is compiled as it is, and so is every mistake told.
  const split = holesOf(code);
  let Markup: SvelteRenderer['component'] | undefined;
  let holes: unknown[] = [];
  try {
    if (split) {
      Markup = componentOf(split.skeleton);
      holes = split.values;
    }
  } catch {}
  if (!Markup) {
    try {
      Markup = componentOf(code);
    } catch (error) {
      const { message, start } = error as Error & { start?: { line: number } };
      // A line after the code is in the script that follows it, so the code ended too soon.
      const codeLine = start && Math.min(start.line, code.split('\n').length);
      throw Object.assign(new SyntaxError(message.split('\n')[0]), {
        codeLine,
      });
    }
  }

  return (args) => ({
    Component: TypedMarkup as SvelteRenderer['component'],
    props: {
      Markup,
      args,
      holes: holes.map((value) => (value instanceof Props ? value.record : value)),
      spreads: holes.flatMap((value, index) => (value instanceof Props ? [index] : [])),
      onError,
    },
  });
}) satisfies RenderFromCode<SvelteRenderer>;
