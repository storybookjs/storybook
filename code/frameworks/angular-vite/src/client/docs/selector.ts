import type { CodeElement } from 'storybook/internal/docs-tools/snippets';

// One of the selectors of a selector list: `button.big[sbButton]:not([disabled])`. Angular matches
// the values of attributes and the classes in lower case.
interface Selector {
  tag?: string;
  attributes: [name: string, value?: string][];
  classes: string[];
  not: Selector[];
}

// Angular's own grammar of a selector, from `CssSelector.parse` of `@angular/compiler`, which the
// manager does not load: `:not(`, a tag, a class or an id, an attribute with or without a value, `)`
// and `,`.
const PART = /(:not\()|([.#]?)([-\w]+)|\[([-.\w*\\$]+)(?:=(["']?)([^\]"']*)\5)?\]|(\))|(\s*,\s*)/g;

function parse(selectorList: string): Selector[] {
  const selector = (): Selector => ({ attributes: [], classes: [], not: [] });
  const list = [selector()];
  let current = list[0];
  let outer: Selector | undefined;
  for (const [, not, dot, name, attribute, , value, close, comma] of selectorList.matchAll(PART)) {
    if (not) {
      outer = current;
      current = selector();
      outer.not.push(current);
    } else if (name) {
      if (dot) {
        if (dot === '.') {
          current.classes.push(name);
        } else {
          current.attributes.push(['id', name]);
        }
      } else {
        current.tag = name;
      }
    } else if (attribute) {
      current.attributes.push([attribute.replaceAll('\\', ''), value]);
    } else if (close && outer) {
      current = outer;
      outer = undefined;
    } else if (comma && !outer) {
      current = selector();
      list.push(current);
    }
  }
  return list;
}

// The attributes an element writes as Angular matches a selector against them, without their
// namespace and with the text each gives. The dialect reads a binding as the prop it binds, and
// keeps the name of a reference, a structural directive and a binding of a class, style or
// attribute, which match nothing, as `i18n` does not either.
function attributesOf({ props }: CodeElement): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [prop, given] of Object.entries(props)) {
    if (/^[-\w$:]+$/.test(prop) && prop !== 'children' && !/^i18n(-|$)/.test(prop)) {
      const text = 'value' in given && typeof given.value === 'string' ? given.value : '';
      attributes.set(prop.replace(/^[-\w]+:/, ''), text.toLowerCase());
    }
  }
  return attributes;
}

function matches(
  selector: Selector,
  element: CodeElement,
  attributes: Map<string, string>
): boolean {
  const has = ([name, value]: [string, string?]) =>
    attributes.has(name) && (!value || attributes.get(name) === value.toLowerCase());
  const classes = (attributes.get('class') ?? '').split(/\s+/);
  return (
    (selector.tag === undefined || selector.tag === element.name) &&
    selector.attributes.every(has) &&
    selector.classes.every((name) => classes.includes(name.toLowerCase())) &&
    !selector.not.some((not) => matches(not, element, attributes))
  );
}

// Whether a selector names anything; the empty one of a component without docs names nothing.
const named = ({ tag, attributes, classes, not }: Selector) =>
  tag !== undefined || attributes.length + classes.length + not.length > 0;

// The first selector of `selectorList` that `element` matches, as Angular matches a directive.
const matched = (element: CodeElement, selectorList: string) => {
  const attributes = attributesOf(element);
  return parse(selectorList).find(
    (selector) => named(selector) && matches(selector, element, attributes)
  );
};

// Whether `element` matches the CSS selector `selectorList`, as Angular matches a directive.
export const matchesSelector = (element: CodeElement, selectorList: string) =>
  matched(element, selectorList) !== undefined;

// A tag that opens with `tag` and what `selector` names: its attributes and classes.
const opening = (tag: string, { attributes, classes }: Selector) =>
  [
    tag,
    ...attributes.map(([name, value]) => (value ? `${name}="${value}"` : name)),
    ...(classes.length > 0 ? [`class="${classes.join(' ')}"`] : []),
  ].join(' ');

// What a tag opens with to match `selectorList`: the tag, attributes and classes of its first
// selector that names a tag. `undefined` for a list of attribute selectors only.
export function openingOf(selectorList: string): string | undefined {
  const selector = parse(selectorList).find(
    (one): one is Selector & { tag: string } => one.tag !== undefined
  );
  return selector && opening(selector.tag, selector);
}

// How a head names `element`: by its tag and what of it the first selector of `selectorList` that
// it matches names, as `button hlmBtn` for `button[hlmBtn]`.
export function headOf(element: CodeElement, selectorList: string): string | undefined {
  const selector = matched(element, selectorList);
  return selector && opening(element.name, selector);
}
