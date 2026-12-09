import { logger } from 'storybook/internal/client-logger';
import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import {
  type ComponentOptions,
  type InjectionKey,
  type ShallowRef,
  camelize,
  capitalize,
  compile,
  getCurrentInstance,
  h,
  inject,
  isReactive,
  isVNode,
  onErrorCaptured,
  provide,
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
  tags: { name: string; line: number }[];
  onError: (error: unknown) => void;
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
  loc: { start: { line: number } };
  content?: Expression;
  props?: { type: number; name: string; exp?: Expression; arg?: Expression }[];
  condition?: Expression;
  source?: Expression;
  valueAlias?: Expression;
  keyAlias?: Expression;
  objectIndexAlias?: Expression;
};
type Tag = { name: string; line: number };

// The tags of a template that can only be components, as Vue reads them: a custom element's name
// has no capital, Vue's own components resolve themselves, and a tag with a dot reads the setup.
const BUILT_IN = new Set([
  'BaseTransition',
  'Component',
  'KeepAlive',
  'Suspense',
  'Teleport',
  'Transition',
  'TransitionGroup',
]);
const collectTags = (tags: Tag[]) => (node: unknown) => {
  const { type, tag = '', tagType, loc } = node as TemplateNode;
  if (
    type === 1 &&
    tagType === 1 &&
    /^[A-Z]/.test(tag) &&
    !tag.includes('.') &&
    !BUILT_IN.has(tag)
  ) {
    tags.push({ name: tag, line: loc.start.line });
  }
};
// Vue compiles a template it compiled before from its cache, without reading it again.
const tagsOf = new WeakMap<object, Tag[]>();

// Whether a component is one this story knows, looked up as Vue looks up a tag's component.
const knows = (components: object, name: string) =>
  [name, camelize(name), capitalize(camelize(name))].some(
    (key) => key in components || getCurrentInstance()?.appContext.app.component(key)
  );

// The line of the first expression of a template that is no JavaScript, read as Vue reads it in
// development: a value, a listener (its statements when it has a `;`), the names a slot or a
// `v-for` gives.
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
                      : name === 'on' && exp?.content.includes(';')
                        ? areStatements
                        : isValue,
                  ],
                ]
              ),
          ];
          const found = checks.find(
            ([expression, valid]) => expression?.content && !valid(expression.content)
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
  const collected: Tag[] = [];
  try {
    draw = compile(source, {
      nodeTransforms: [collectTags(collected)],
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
  if (!tagsOf.has(draw)) {
    tagsOf.set(draw, collected);
  }
  const tags = tagsOf.get(draw)!;

  // Vue keeps a name that starts with `$` or `_` to itself, and warns for one a setup returns.
  const names = Object.fromEntries(Object.entries(scope).filter(([name]) => !/^[$_]/.test(name)));

  const typed: ArgsStoryFn<VueRenderer> = (args, context) => {
    const story = render(args, context);
    const own: ComponentOptions = typeof story === 'function' || isVNode(story) ? {} : story;
    const shown = drawn.get(context.canvasElement) ?? shallowRef<Edit>();
    drawn.set(context.canvasElement, shown);
    if (shown.value?.draw !== draw) {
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
            const unknown = shown.value!.tags.find(
              ({ name }) => !knows(template.components!, name)
            );
            if (unknown) {
              throw new Error(
                `\`<${unknown.name}>\` on line ${unknown.line} is no component this story knows.`
              );
            }
            last = bail(shown.value!.draw(context, shown.value!.cache));
          } catch (error) {
            if (last === undefined) {
              throw error;
            }
            logger.error(error);
            shown.value!.onError(error);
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
