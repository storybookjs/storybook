import { logger } from 'storybook/internal/client-logger';
import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import {
  type Component,
  type ComponentOptions,
  type InjectionKey,
  type ShallowRef,
  type VNode,
  Fragment,
  compile,
  h,
  inject,
  isReactive,
  isVNode,
  onErrorCaptured,
  provide,
  resolveComponent,
  shallowRef,
  toRefs,
} from 'vue';

import { typedRenders } from './render.ts';
import type { VueRenderer } from './types.ts';

type Edit = {
  draw: (context: object, cache: unknown[]) => unknown;
  // The cache of `v-once` and `v-memo`, by place in the template: the edit's own, on each canvas.
  cache: unknown[];
  // The tags of the edit that only a component can answer to, with their line.
  tags: Tag[];
  onError: Parameters<RenderFromCode<VueRenderer>>[1]['onError'];
};

// The edit each canvas is drawn by. A story that typed code draws already takes the next edit in
// place: what its setup holds stays, and so does what the components of its template hold, as the
// template's component stays and only its render follows the edit.
const drawn = new WeakMap<HTMLElement, ShallowRef<Edit | undefined>>();

// Vue's diff trusts what the compiler marked of a template's vnodes only between two drawings of
// the same template. An edit draws another one, so each vnode of the template says what Vue's own
// render functions and slots written by hand say: compare all of me (`PatchFlags.BAIL` of
// `@vue/shared`, which `vue` does not hand out). The vnodes a component draws itself keep their
// marks. A vnode drawn again, as one of `v-once`, is compared in full already.
const BAIL = -2;
// The fragment Vue makes of a template of more than one root (`PatchFlags.STABLE_FRAGMENT`).
const STABLE_FRAGMENT = 64;
const bailed = new WeakSet<object>();
function bail<Node>(node: Node): Node {
  if (Array.isArray(node)) {
    node.forEach(bail);
  } else if (isVNode(node) && !bailed.has(node)) {
    bailed.add(node);
    node.patchFlag = BAIL;
    // What a `<Suspense>` shows, which Vue takes from its slots when the vnode is made.
    const suspense = node as { ssContent?: unknown; ssFallback?: unknown };
    bail(suspense.ssContent);
    bail(suspense.ssFallback);
    const { children } = node;
    if (Array.isArray(children)) {
      children.forEach(bail);
    } else if (children && typeof children === 'object' && !isVNode(children)) {
      // Slots as a render function writes them, without the compiler's mark of stable slots.
      node.children = Object.fromEntries(
        Object.entries(children).flatMap(([name, slot]) =>
          typeof slot === 'function' ? [[name, (...props: unknown[]) => bail(slot(...props))]] : []
        )
      );
    }
  }
  return node;
}

// What Vue's compiler hands each node of a template to: the node, as far as it is read here. An
// element (1) has a tag and directives (7), an interpolation (5) an expression, a branch of `v-if`
// (10) its condition, and a `v-for` (11) its list and the names it gives.
type Expression = { content: string; isStatic?: boolean; loc: { start: { line: number } } };
type TemplateNode = {
  type: number;
  tag?: string;
  tagType?: number;
  loc: { start: { line: number; offset: number }; end: { offset: number }; source: string };
  children?: TemplateNode[];
  content?: Expression;
  props?: {
    type: number;
    name: string;
    rawName?: string;
    exp?: Expression;
    arg?: Expression;
    loc: { start: { line: number; offset: number } };
  }[];
  condition?: Expression;
  source?: Expression;
  valueAlias?: Expression;
  keyAlias?: Expression;
  objectIndexAlias?: Expression;
};
type NodeTransform = NonNullable<
  NonNullable<Parameters<typeof compile>[1]>['nodeTransforms']
>[number];
type Tag = { name: string; line: number };
// What a template holds that only a component can answer to, and the first mistake in it that a
// production build of Vue's compiler leaves unsaid: it checks less than its development build.
type Read = { tags: Tag[]; mistake?: { message: string; line: number } };

// The tags of a template that can only be components, as Vue reads them: a custom element's name
// has no capital, and Vue's own components resolve themselves. A template compiled in a browser
// resolves a tag with a dot by its whole name too, so `<Modal.Root>` finds no `Modal` of the setup.
const BUILT_IN = new Set([
  'BaseTransition',
  'Component',
  'KeepAlive',
  'Suspense',
  'Teleport',
  'Transition',
  'TransitionGroup',
]);
// Whether code is an array as a whole, as `[a(), b()]`, and not a member of one, as `[a, b][i]`.
function isArray(code: string) {
  const trimmed = code.trim();
  let depth = 0;
  let quote: string | undefined;
  for (const [index, char] of [...trimmed].entries()) {
    if (quote) {
      quote = char === quote && trimmed[index - 1] !== '\\' ? undefined : quote;
    } else if (`'"\``.includes(char)) {
      quote = char;
    } else if (char === '[') {
      depth++;
    } else if (char === ']' && --depth === 0) {
      return index === trimmed.length - 1 && trimmed.startsWith('[');
    }
  }
  return false;
}

// Where text is only text, `<` too.
const RAW_TEXT = new Set(['textarea', 'title', 'script', 'style']);
const lineIn = ({ loc }: TemplateNode, index: number) =>
  loc.start.line + loc.source.slice(0, index).split('\n').length - 1;

const readTemplate =
  (template: string, read: Read) => (node: unknown, context: { parent: TemplateNode | null }) => {
    const { type, tag = '', tagType, loc, props = [], children = [] } = node as TemplateNode;
    const mistake = (message: string, line: number) => {
      read.mistake ??= { message, line };
    };
    if (type === 1 && tagType === 1 && /^[A-Z]/.test(tag) && !BUILT_IN.has(tag)) {
      read.tags.push({ name: tag, line: loc.start.line });
    }
    // A tag or a comment left open, which the build leaves out, and of which it may draw the rest
    // as text: what of the template no node holds, but for whitespace and comments.
    if (type === 0) {
      const ends = [0, ...children.map((child) => child.loc.end.offset)];
      const starts = [...children.map((child) => child.loc.start.offset), template.length];
      for (const [index, from] of ends.entries()) {
        const gap = template
          .slice(from, starts[index])
          .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/\S/g, ' '));
        if (gap.trim()) {
          const at = from + gap.search(/\S/);
          mistake('A tag or a comment is left open.', template.slice(0, at).split('\n').length);
        }
      }
    }
    for (const [index, prop] of (type === 1 ? props : []).entries()) {
      // An attribute that follows the one before it without a space, as Vue says in development.
      if (index > 0 && !/\s/.test(template[prop.loc.start.offset - 1] ?? ' ')) {
        mistake(
          `\`${prop.rawName ?? prop.name}\` follows the attribute before it without a space.`,
          prop.loc.start.line
        );
      }
      // A listener that is an array, which a bundled Vue takes for the name of a handler and
      // evaluates as it draws: it is statements, as Vue's compiler of single-file components reads
      // it, and as Prettier writes `[a(), b()];` without its `;`.
      if (prop.type === 7 && prop.name === 'on' && prop.exp && isArray(prop.exp.content)) {
        prop.exp.content += ';';
      }
      // An attribute named with a quote, a `<` or a leading `=`, which no element can have.
      if (/^=|["'<]/.test(prop.rawName ?? prop.name)) {
        mistake(
          `\`${prop.rawName ?? prop.name}\` is no name of an attribute.`,
          prop.loc.start.line
        );
      }
    }
    // A `<` that starts no tag yet, as one is typed, which Vue draws as text, and a tag left open
    // that the build drops and of which it draws the rest as the text before it: no text is
    // written with a `<` before a letter. A build drops the comments in text, whose `<` this is not.
    const source = loc.source.replace(/<!--[\s\S]*?-->/g, (comment) =>
      comment.replace(/[^\n]/g, ' ')
    );
    const index = source.search(/<(?:[ \t]*(?:\n|$)|[A-Za-z/])/);
    if (type === 2 && index !== -1 && !RAW_TEXT.has(context.parent?.tag ?? '')) {
      mistake(
        /^<[ \t]*(?:\n|$)/.test(source.slice(index))
          ? '`<` starts no tag: `&lt;` writes the character.'
          : 'A tag or a comment is left open.',
        lineIn(node as TemplateNode, index)
      );
    }
  };
// Vue compiles a template it compiled before from its cache, without reading it again.
const readOf = new WeakMap<object, Read>();

// The line of the first expression of a template that is no JavaScript, read as Vue reads it in
// development: a value, a listener of an event (its statements when it has a `;`), the names a
// slot or a `v-for` gives.
function lineOfInvalidExpression(template: string): number | undefined {
  const invalid = (code: string) => {
    try {
      new Function(code);
      return false;
    } catch {
      return true;
    }
  };
  const isValue = (code: string) => !invalid(`return (${code})`);
  const areNames = (code: string) => !invalid(`(${code}) => {}`);
  const areStatements = (code: string) => !invalid(code);
  let line: number | undefined;
  try {
    compile(template, {
      nodeTransforms: [
        (node) => {
          const {
            type,
            content,
            props = [],
            condition,
            source,
            ...v
          } = node as unknown as TemplateNode;
          const aliases = [v.valueAlias, v.keyAlias, v.objectIndexAlias].filter(Boolean);
          const names = aliases[0] && {
            ...aliases[0],
            content: aliases.map((alias) => alias!.content).join(', '),
          };
          const checks: [Expression | undefined, (code: string) => boolean][] = [
            [type === 5 ? content : undefined, isValue],
            [condition, isValue],
            [type === 11 ? source : undefined, isValue],
            [names, areNames],
            ...props
              .filter((prop) => prop.type === 7)
              .flatMap(
                ({ name, exp, arg }): [Expression | undefined, (code: string) => boolean][] => [
                  [arg && !arg.isStatic ? arg : undefined, isValue],
                  [
                    exp,
                    name === 'slot'
                      ? areNames
                      : name === 'on' && arg && exp?.content.includes(';')
                        ? areStatements
                        : isValue,
                  ],
                ]
              ),
          ];
          const found = checks.find(
            ([expression, valid]) => expression?.content.trim() && !valid(expression.content)
          );
          if (found) {
            line = found[0]!.loc.start.line;
            throw found;
          }
        },
      ],
    });
  } catch {}
  return line;
}

// What the story's setup returned, and its args, for the template of each edit to name.
const STORY: InjectionKey<object> = Symbol('story');

export const renderFromCode: RenderFromCode<VueRenderer> = (code, { scope, render, onError }) => {
  // Vue reads a template that starts with `#` as the selector of an element.
  const source = code.replace(/^#/, '&#35;');
  let draw;
  const read: Read = { tags: [] };
  try {
    draw = compile(source, {
      nodeTransforms: [readTemplate(source, read) as unknown as NodeTransform],
      onError: ({ message, loc }) => {
        throw Object.assign(
          new SyntaxError(loc ? `${message} (${loc.start.line}:${loc.start.column})` : message),
          { codeLine: loc?.start.line }
        );
      },
    });
  } catch (error) {
    // Vue's compiler in a browser checks no expression, so an expression that is no JavaScript
    // fails the whole render it makes, which names no line.
    if (error instanceof SyntaxError && !('codeLine' in error)) {
      Object.assign(error, { codeLine: lineOfInvalidExpression(source) });
    }
    throw error;
  }
  if (!readOf.has(draw)) {
    readOf.set(draw, read);
  }
  const { tags, mistake } = readOf.get(draw)!;
  if (mistake) {
    throw Object.assign(new SyntaxError(`${mistake.message} (${mistake.line})`), {
      codeLine: mistake.line,
    });
  }

  // Vue keeps a name that starts with `$` or `_` to itself, and warns for one a setup returns.
  const names = Object.fromEntries(Object.entries(scope).filter(([name]) => !/^[$_]/.test(name)));

  const typed: ArgsStoryFn<VueRenderer> = (args, context) => {
    const story = render(args, context);
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    const shown = drawn.get(context.canvasElement) ?? shallowRef<Edit>();
    drawn.set(context.canvasElement, shown);
    // Each edit by the `onError` of its own: Vue compiles code typed again into the same `draw`.
    if (shown.value?.onError !== onError) {
      shown.value = { draw: draw as Edit['draw'], cache: [], tags, onError };
    }

    // The template's component, which the story keeps while it is typed in. An edit that throws
    // while it is drawn leaves the drawing before it, and what its components hold, as it was.
    let last: unknown;
    const template: ComponentOptions = {
      ...own,
      // Inherited, not registered: Vue warns for a registered name of an HTML tag, such as `meta`.
      components: { __proto__: scope, ...own.components },
      setup: () => ({ ...names, ...inject(STORY) }),
      // Marked as Vue marks a template it compiles at runtime, which names what it reads by `with`.
      render: Object.assign(
        (context: object) => {
          try {
            // Vue gives back the name of a tag that no component answers to.
            const unknown = shown.value!.tags.find(
              ({ name }) => typeof resolveComponent(name) === 'string'
            );
            if (unknown) {
              throw new Error(
                `\`<${unknown.name}>\` on line ${unknown.line} is no component this story knows.`
              );
            }
            // Under one fragment, which a template of more than one root also is, so that typing
            // a second root after the first draws the first in place.
            // A root that is a fragment of its own, as one of `v-for`, stays one.
            const vnode = shown.value!.draw(context, shown.value!.cache);
            const roots =
              isVNode(vnode) &&
              vnode.type === Fragment &&
              vnode.key == null &&
              vnode.patchFlag > 0 &&
              vnode.patchFlag & STABLE_FRAGMENT
                ? vnode.children
                : [vnode];
            last = bail(h(Fragment, null, roots as VNode[]));
          } catch (error) {
            // The first edit that throws draws the story as its file draws it, so that the edits
            // after it draw in place, as after one that does not compile. A template of the
            // file is drawn with the state of the story's setup, which the edits after it keep.
            last ??=
              !own.render && typeof own.template === 'string' && !own.template.startsWith('#')
                ? h({ ...own, components: template.components, setup: template.setup })
                : isVNode(story)
                  ? story
                  : h(story as Component);
            logger.error(error);
            shown.value!.onError(error, { drawing: true });
          }
          return last;
        },
        { _rc: true }
      ),
    };

    // The story's own setup runs a level below where its errors are caught, as a hook of it may
    // throw for what an edit wrote, such as a ref the template no longer gives.
    const ownSetup: ComponentOptions = {
      props: own.props,
      setup(props, setupContext) {
        const state = own.setup?.(props, setupContext);
        provide(STORY, { ...toRefs(args), ...(isReactive(state) ? toRefs(state) : state) });
        return () => h(template);
      },
    };
    return {
      setup() {
        onErrorCaptured((error) => {
          logger.error(error);
          shown.value!.onError(error);
          return false;
        });
        return () => h(ownSetup);
      },
    };
  };
  typedRenders.add(typed);
  return typed;
};
