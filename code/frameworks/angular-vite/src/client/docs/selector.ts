import type { CodeElement } from 'storybook/internal/docs-tools/snippets';

// `element` as an element the browser matches selectors against, as Angular matches a directive:
// with the attributes it writes, without their namespace, and their text in lower case, as Angular
// compares it. The dialect reads a binding as the prop it binds, and keeps the name of a reference,
// a structural directive and a binding of a class, style or attribute, which match nothing, as
// `i18n` does not either. It is made in a document of its own, which runs no custom element's code.
function probe({ name, props }: CodeElement): Element | undefined {
  try {
    const probed = document.implementation.createHTMLDocument('').createElement(name);
    for (const [prop, given] of Object.entries(props)) {
      if (/^[-\w:]+$/.test(prop) && prop !== 'children' && !/^i18n(-|$)/.test(prop)) {
        const text = 'value' in given && typeof given.value === 'string' ? given.value : '';
        try {
          probed.setAttribute(prop.replace(/^[-\w]+:/, ''), text.toLowerCase());
        } catch {
          // A name the browser refuses matches no selector.
        }
      }
    }
    return probed;
  } catch {
    return undefined;
  }
}

// The first selector of `selectorList` that `element` matches, as Angular matches a directive, with
// the values the browser takes only in quotes quoted (`h2[level=2]`). The empty selector of a
// component without docs matches nothing.
const matched = (element: CodeElement, selectorList: string) => {
  const probed = probe(element);
  return selectorList
    .split(',')
    .map((selector) => selector.trim())
    .find((selector) => {
      try {
        const quoted = selector.replace(/=([^\]"']*)\]/g, '="$1"]');
        return probed?.matches(quoted.toLowerCase()) ?? false;
      } catch {
        return false;
      }
    });
};

export const matchesSelector = (element: CodeElement, selectorList: string) =>
  matched(element, selectorList) !== undefined;

// How a head names `element`: by its tag and the first selector of `selectorList` it matches, as
// `button[hlmBtn]`, or `span[hlmTooltip]` for `[hlmTooltip]`.
export function headOf(element: CodeElement, selectorList: string): string | undefined {
  const selector = matched(element, selectorList);
  return selector && `${element.name}${selector.replace(/^[-\w]+/, '')}`;
}

// What a tag opens with to match `selectorList`: the tag, attributes and classes of its first
// selector that names a tag, without what a `:not` names. `undefined` for attribute selectors only.
export function openingOf(selectorList: string): string | undefined {
  const selector = selectorList
    .split(',')
    .map((one) => one.trim().replace(/:not\([^)]*\)/g, ''))
    .find((one) => /^[-\w]/.test(one));
  if (!selector) {
    return undefined;
  }
  const attributes = [...selector.matchAll(/\[([^\]=]+)(?:=(["']?)([^\]"']*)\2)?\]/g)];
  const classes = [...selector.replace(/\[[^\]]*\]/g, '').matchAll(/\.([-\w]+)/g)];
  return [
    selector.match(/^[-\w]+/)![0],
    ...attributes.map(([, name, , value]) => (value ? `${name}="${value}"` : name)),
    ...(classes.length > 0 ? [`class="${classes.map(([, name]) => name).join(' ')}"`] : []),
  ].join(' ');
}
