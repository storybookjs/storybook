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
  createCssSelectorFromNode,
  parseTemplate,
  tmplAstVisitAll,
} from '@angular/compiler';

import { ɵtransitiveScopesFor as transitiveScopesFor } from '@angular/core';

import { getCompiledSelectorsInputs } from './renderer/utils/NgComponentAnalyzer.ts';

// Elements whose text Angular keeps as written, and an attribute that leaves an element unbound.
const VERBATIM = new Set(['pre', 'textarea', 'template']);
const UNBOUND = 'ngNonBindable';

// The binding types that bind a value; an animation's trigger takes no expression.
const BINDS = new Set([
  BindingType.Property,
  BindingType.Attribute,
  BindingType.Class,
  BindingType.Style,
]);

const schema = new DomElementSchemaRegistry();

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

// The declarables an NgModule exports, transitively, also of `forRoot()`, or else the declarable.
const exported = (imported: unknown): unknown[] => {
  const type = (imported as { ngModule?: unknown } | null)?.ngModule ?? imported;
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

/**
 * A template that reads its values from props, its skeleton, and those values. Angular decides at
 * creation what an element is from what is written on it: which directives match, where a parent
 * projects it, what a directive injects. On each check it re-reads only what is bound or
 * interpolated. So text and a literal a binding holds are values, and a written attribute is one
 * only where it gives an input of a component or directive among `classes`, no selector or
 * projection names it, and it names no property of the element. Such an attribute stays as written
 * and is bound beside it. A directive that
 * reads such an attribute when it is made (`HostAttributeToken`) keeps what it read.
 *
 * The skeleton leaves the values out: templates that differ in their values only have the same
 * skeleton, and the one drawn before draws the values of the other, so Angular draws an edit of a
 * value into the running app, which keeps what a reader did there. `undefined` for a template
 * Angular cannot read.
 */
export function templateValues(
  template: string,
  classes: readonly unknown[]
): { template: string; skeleton: string; values: Record<string, unknown> } | undefined {
  // As Angular reads a template it compiles: text collapsed and with its references read.
  const { nodes, errors } = parseTemplate(template, '', { preserveWhitespaces: false });
  if (errors?.length) {
    return undefined;
  }
  // The inputs of each component or directive by its selectors, and the attributes any selector
  // or projection names.
  const matcher = new SelectorMatcher<string[]>();
  const selecting = new Set<string>();
  for (const declarable of classes.filter(Boolean).flatMap(exported)) {
    const compiled = getCompiledSelectorsInputs(declarable);
    for (const selector of compiled ? cssSelectors(compiled.selectors) : []) {
      attributesOf(selector).forEach((name) => selecting.add(name));
      matcher.addSelectables([selector], compiled!.inputs);
    }
    for (const projected of compiled?.projects ?? []) {
      CssSelector.parse(projected)
        .flatMap(attributesOf)
        .forEach((name) => selecting.add(name));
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
      if (element.i18n || element.attributes.some(({ name }) => name === UNBOUND)) {
        return;
      }
      const inputs = new Set<string>();
      matcher.match(createCssSelectorFromNode(element), (_, taken) =>
        taken.forEach((input) => inputs.add(input))
      );
      // An attribute that names a property of the element, as `disabled`, `id` or `href`, a
      // directive may bind on its host too, and Angular checks some once bound. Angular binds
      // `[class]` and `[style]` to the element too, also on a container, and binds no attribute
      // named as an event handler (`only`).
      const gives = (name: string) =>
        inputs.has(name) &&
        !selecting.has(name) &&
        !schema.hasProperty(element.name, schema.getMappedPropName(name), []) &&
        !/^(class|style|on.*)$/i.test(name);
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
      if (!VERBATIM.has(element.name)) {
        super.visitElement(element);
      }
    }

    override visitTemplate(template: TmplAstTemplate) {
      if (!template.i18n) {
        super.visitTemplate(template);
      }
    }

    override visitText({ sourceSpan, value }: TmplAstText) {
      edits.push([sourceSpan.fullStart.offset, sourceSpan.end.offset, value, (p) => `{{ ${p} }}`]);
    }
  }

  // A binding of a value that holds a literal, whatever it binds to, binds the same from a prop.
  const literal = ({ type, value, valueSpan }: TmplAstBoundAttribute) => {
    const ast = value instanceof ASTWithSource ? value.ast : value;
    if (ast instanceof LiteralPrimitive && valueSpan && BINDS.has(type)) {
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
  return { template: drawn + template.slice(at), skeleton: skeleton + template.slice(at), values };
}
