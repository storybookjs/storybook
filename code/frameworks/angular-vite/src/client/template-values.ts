import {
  ASTWithSource,
  BindingType,
  CssSelector,
  DomElementSchemaRegistry,
  LiteralPrimitive,
  SelectorMatcher,
  type TmplAstBoundAttribute,
  type TmplAstElement,
  TmplAstRecursiveVisitor,
  type TmplAstTemplate,
  type TmplAstText,
  core,
  createCssSelectorFromNode,
  parseTemplate,
  tmplAstVisitAll,
} from '@angular/compiler';

import { ɵtransitiveScopesFor as transitiveScopesFor } from '@angular/core';

import { getCompiledSelectorsInputs } from './renderer/utils/NgComponentAnalyzer.ts';

// Elements whose text Angular keeps as written, and attributes that keep an element's content as
// written or unbound.
const VERBATIM = new Set(['pre', 'textarea', 'template']);
const KEEPING = new Set(['ngNonBindable', 'ngPreserveWhitespaces']);

// Whether the browser gives an attribute a meaning on an element of `tag`, as `type` on an input,
// or `id`, `title` and `slot` on any: a binding of an input by that name leaves it off the element.
// Angular names an element of another namespace, as SVG, `:svg:circle`; all of those count.
const ofElement = (tag: string, name: string) =>
  name === 'class' || tag.startsWith(':') || name in document.createElement(tag);

// The whitespace Angular collapses in text; a no-break space is not among it.
const SPACE =
  '[ \\f\\n\\r\\t\\v\\u1680\\u180e\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]';
const WHITESPACE = new RegExp(`${SPACE}+`, 'g');
const EDGES = new RegExp(`^${SPACE}+|${SPACE}+$`, 'g');

// Attributes that stay as written: Angular merges a class with those of directives, which read it
// as written when they are made; forms directives match a `type` by its text.
const WRITTEN = new Set(['class', 'type', 'ngProjectAs']);

// Whether Angular sanitizes or refuses an attribute that is bound, as a link, a style, an iframe's
// `src`, or its `allow`; a written one it trusts.
const schema = new DomElementSchemaRegistry();
const checked = (tag: string, name: string) =>
  schema.securityContext(tag, name, true) !== core.SecurityContext.NONE;

// Angular's flags in a `CssSelectorList`: what follows a flag with `NOT` is a `:not` of a tag, of
// attributes or of classes, and what follows `CLASS` is classes.
const NOT = 1;
const ELEMENT = 4;
const CLASS = 8;

// The selectors of a declarable, from the `CssSelectorList` Angular compiles them to: a tag, pairs
// of an attribute and its value, classes after a flag, and the same for each `:not`. A list of
// another shape gives none, so that nothing of the elements its declarable matches is known.
const cssSelectors = (list: unknown[][]) => {
  const selectors = list.map(([tag, ...parts]) => {
    const selector = new CssSelector();
    selector.setElement(typeof tag === 'string' ? tag || null : undefined);
    let [part, reads, of] = [undefined as unknown, 'attributes', selector];
    for (let index = 0; index < parts.length; index += 1) {
      part = parts[index];
      if (typeof part === 'number') {
        if (part & NOT) {
          of = new CssSelector();
          selector.notSelectors.push(of);
        }
        reads = part & ELEMENT ? 'tag' : part & CLASS ? 'classes' : 'attributes';
      } else if (typeof part !== 'string' || typeof tag !== 'string') {
        return undefined;
      } else if (reads === 'tag') {
        of.setElement(part);
        reads = 'attributes';
      } else if (reads === 'classes') {
        of.addClassName(part);
      } else if (typeof parts[index + 1] === 'string') {
        of.addAttribute(part, parts[(index += 1)] as string);
      } else {
        return undefined;
      }
    }
    // As Angular reads a selector of `:not`s only.
    if (!tag && !selector.attrs.length && !selector.classNames.length) {
      selector.setElement('*');
    }
    return selector;
  });
  return selectors.every(Boolean) ? (selectors as CssSelector[]) : [];
};

// The names of the attributes a selector or its `:not`s name.
const attributesOf = ({ attrs, notSelectors }: CssSelector): string[] => [
  ...attrs.filter((_, index) => index % 2 === 0),
  ...notSelectors.flatMap(attributesOf),
];

// The declarables an NgModule exports, transitively, or else the declarable itself.
const exported = (type: unknown): unknown[] => {
  try {
    if (!(type as { ɵmod?: unknown } | null)?.ɵmod) {
      return [type];
    }
    const scopes = transitiveScopesFor(type as never).exported;
    return [...scopes.directives, ...scopes.pipes];
  } catch {
    return [type];
  }
};

// What a component or directive an element matches takes: its inputs, by the name a template
// binds, and the attributes its selector names, which must stay as written for it to match.
interface Takes {
  inputs: Set<string>;
  named: Set<string>;
}

/**
 * A template that reads its literal values from props, and those values: a literal a binding holds
 * (`[label]="'Save'"`), text between tags, and the text an attribute gives an input of a component
 * or directive among `classes` (`size="large"`). Such an attribute stays as written, so the
 * template draws what the template it is read from draws, and is bound beside it. The skeleton
 * leaves it out: templates that differ in their values only have the same skeleton, and a template
 * drawn before draws the values of the other, so Angular draws an edit of a value into the running
 * app, which keeps what a reader did there.
 * `undefined` for a template Angular cannot read.
 */
export function templateValues(
  template: string,
  classes: readonly unknown[]
): { template: string; skeleton: string; values: Record<string, unknown> } | undefined {
  const { nodes, errors } = parseTemplate(template, '', {
    preserveWhitespaces: true,
  });
  if (errors?.length) {
    return undefined;
  }
  const matcher = new SelectorMatcher<Takes>();
  // The attributes any selector names, which decide what directives an element has, and whether
  // every declarable is known, so that an attribute no input takes is surely the element's own.
  const selecting = new Set<string>();
  let known = true;
  for (const declarable of classes.filter(Boolean).flatMap(exported)) {
    try {
      const compiled = getCompiledSelectorsInputs(declarable);
      const selectors = compiled ? cssSelectors(compiled.selectors) : [];
      known &&= selectors.length > 0 || Boolean((declarable as { ɵpipe?: unknown }).ɵpipe);
      for (const selector of selectors) {
        const named = new Set(selector.attrs.filter((_, index) => index % 2 === 0));
        attributesOf(selector).forEach((name) => selecting.add(name));
        matcher.addSelectables([selector], {
          inputs: new Set(compiled!.inputs),
          named,
        });
      }
      // What a component projects its content by.
      const projecting = (declarable as { ɵcmp?: { ngContentSelectors?: string[] } }).ɵcmp;
      for (const projected of projecting?.ngContentSelectors ?? []) {
        CssSelector.parse(projected)
          .flatMap(attributesOf)
          .forEach((name) => selecting.add(name));
      }
    } catch {
      // A declarable Angular cannot read leaves unknown what its attributes are.
      known = false;
    }
  }

  // Where a value stands, what it is, how the template reads it from the prop `name`, and whether
  // the template keeps it as written before that.
  const edits: [
    start: number,
    end: number,
    value: unknown,
    read: (name: string) => string,
    kept?: boolean,
  ][] = [];

  class Values extends TmplAstRecursiveVisitor {
    override visitElement(element: TmplAstElement) {
      if (element.i18n || element.attributes.some(({ name }) => KEEPING.has(name))) {
        return;
      }
      const takes: Takes = { inputs: new Set(), named: new Set() };
      matcher.match(createCssSelectorFromNode(element), (_, { inputs, named }) => {
        inputs.forEach((input) => takes.inputs.add(input));
        named.forEach((name) => takes.named.add(name));
      });
      // Angular binds no attribute named as an event handler (`only`), so such an input stays too.
      const gives = (name: string) =>
        takes.inputs.has(name) &&
        !takes.named.has(name) &&
        !ofElement(element.name, name) &&
        !/^on/i.test(name);
      // An input given as text is also an attribute of the element, and one bound to a literal is
      // not: both read the attribute from a prop, which holds nothing for the binding, so the one
      // form written over the other has the same skeleton. A container has no attributes.
      const attribute = (name: string, end: number, value: string | null) => {
        if (element.name !== 'ng-container') {
          edits.push([end, end, value, (prop) => ` [attr.${name}]="${prop}"`]);
        }
      };
      for (const { name, value, sourceSpan, i18n } of element.attributes) {
        if (gives(name) && !i18n) {
          const end = sourceSpan.end.offset;
          edits.push([sourceSpan.start.offset, end, value, (prop) => `[${name}]="${prop}"`, true]);
          attribute(name, end, value);
        }
      }
      // An input given as text too keeps its attribute, which the binding wins only as an input.
      const written = new Set(element.attributes.map(({ name }) => name));
      for (const input of element.inputs) {
        if (
          literal(input) &&
          input.type === BindingType.Property &&
          gives(input.name) &&
          !written.has(input.name)
        ) {
          attribute(input.name, input.sourceSpan.end.offset, null);
        }
      }
      // An attribute that gives no input is the element's own, and is set beside it from a prop.
      const bound = new Set(element.inputs.map((input) => input.name));
      for (const { name, value, sourceSpan, i18n } of element.attributes) {
        if (
          known &&
          element.name !== 'ng-container' &&
          !takes.inputs.has(name) &&
          !bound.has(name) &&
          !selecting.has(name) &&
          !WRITTEN.has(name) &&
          !/^on|:|^animate\./i.test(name) &&
          !checked(element.name, name) &&
          !i18n
        ) {
          const { start, end } = sourceSpan;
          edits.push([start.offset, end.offset, value, (prop) => `[attr.${name}]="${prop}"`, true]);
        }
      }
      if (!VERBATIM.has(element.name)) {
        super.visitElement(element);
      }
    }

    override visitTemplate(template: TmplAstTemplate) {
      if (!template.i18n) {
        super.visitTemplate(template);
      }
    }

    override visitText({ sourceSpan, value: read }: TmplAstText) {
      const written = template.slice(sourceSpan.start.offset, sourceSpan.end.offset);
      const text = written.replace(EDGES, '');
      // Text with a character reference holds what Angular reads, but not one at an edge, which
      // can be whitespace, or Angular's own `&ngsp;`.
      if (text && !(text.includes('&') && /^&|;$|&ngsp;/.test(text))) {
        const start = sourceSpan.start.offset + written.indexOf(text);
        const value = read.replace(EDGES, '').replace(WHITESPACE, ' ');
        edits.push([start, start + text.length, value, (prop) => `{{ ${prop} }}`]);
      }
    }
  }

  // A binding that holds a literal, whatever it binds to, binds the same from a prop.
  const literal = ({ value, valueSpan }: TmplAstBoundAttribute) => {
    const ast = value instanceof ASTWithSource ? value.ast : value;
    if (ast instanceof LiteralPrimitive && valueSpan) {
      edits.push([valueSpan.start.offset, valueSpan.end.offset, ast.value, (prop) => prop]);
      return true;
    }
    return false;
  };

  tmplAstVisitAll(new Values(), nodes);
  // Named in the order they are written, so the same template reads the same props.
  const values: Record<string, unknown> = {};
  let [drawn, skeleton, at] = ['', '', 0];
  edits
    .sort(([a], [b]) => a - b)
    .forEach(([start, end, value, read, kept], index) => {
      const before = template.slice(at, start);
      values[`__sbValue${index}`] = value;
      drawn += before + (kept ? `${template.slice(start, end)} ` : '') + read(`__sbValue${index}`);
      skeleton += before + read(`__sbValue${index}`);
      at = end;
    });
  return {
    template: drawn + template.slice(at),
    skeleton: skeleton + template.slice(at),
    values,
  };
}
