import type { SBType, StrictArgTypes } from 'storybook/internal/types';

import type { Docgen, Type } from '../svelte2tsx/generate-docgen.ts';

function summary(type: Type | undefined): string | undefined {
  if (!type) {
    return undefined;
  }
  if ('text' in type) {
    return type.text;
  }
  if ('types' in type) {
    return type.types
      .filter((t) => t.type !== 'null')
      .map(summary)
      .join(type.type === 'union' ? ' | ' : ' & ');
  }
  return type.type;
}

function storybookType(type: Type | undefined): SBType {
  if (!type) {
    return { name: 'other', value: 'unknown' };
  }
  switch (type.type) {
    case 'union':
    case 'intersection': {
      const members = type.types.filter((member) => member.type !== 'null');
      if (members.length === 1) return storybookType(members[0]);
      return { name: 'other', value: summary(type) ?? 'unknown' };
    }
    case 'array':
    case 'object':
      return { name: 'other', value: type.text === '{}' ? 'object' : type.text };
    case 'function':
      return { name: 'function', raw: type.text };
    case 'literal':
      return { name: 'literal', value: type.value };
    case 'any':
      return { name: 'other', value: 'any' };
    case 'null':
    case 'undefined':
    case 'void':
      return { name: 'other', value: type.type };
    default:
      return { name: type.type };
  }
}

function withoutNullish(type: Type | undefined): Type | undefined {
  if (type?.type !== 'union') return type;
  const members = type.types.filter(
    (member) => member.type !== 'null' && member.type !== 'undefined'
  );
  return members.length === 1 ? members[0] : { ...type, types: members };
}

// An element of the page, such as the `ref` a component binds its root element to. A `<form>` or a
// `<select>` has an index of its items, which makes it an array here.
const isElement = (type: Type): boolean =>
  ((type.type === 'object' || type.type === 'array') &&
    /^(?:HTML\w*|SVG\w*|MathML)?Element$/.test(type.text)) ||
  (type.type === 'union' && type.types.every(isElement));

export function createServerArgTypes(docgen: Docgen): StrictArgTypes {
  const argTypes: StrictArgTypes = {};
  for (const prop of docgen.props) {
    const typeSummary = summary(prop.type);
    const type = withoutNullish(prop.type);
    const slot = /^Snippet(?:<|$)/.test(prop.typeText ?? '');
    const callable =
      type?.type === 'function' ||
      (type?.type === 'union' && type.types.some((member) => member.type === 'function'));
    // No control can give an element. One the component binds, such as `ref`, it gives itself, to
    // `bind:ref`, so it has no row, as React's `ref` has none.
    const element = type !== undefined && isElement(type);
    const bound = element && (prop.jsDocTags ?? []).some(({ name }) => name === 'bindable');
    const literals = type?.type === 'union' ? type.types : [];
    const values = literals.flatMap((type) =>
      type.type === 'literal' && typeof type.value !== 'boolean' ? [type.value] : []
    );
    const enumValues = values.length > 0 && values.length === literals.length ? values : undefined;
    const jsDocTags: Record<string, string[]> = {};
    for (const tag of prop.jsDocTags ?? []) {
      (jsDocTags[tag.name] ??= []).push(tag.text);
    }
    const defaultValue = prop.defaultValue?.text ?? jsDocTags.default?.[0];
    argTypes[prop.name] = {
      name: prop.name,
      description: prop.description,
      type: {
        ...(enumValues
          ? { name: 'enum', value: enumValues }
          : slot
            ? { name: 'other', value: typeSummary ?? 'unknown' }
            : storybookType(prop.type)),
        required: prop.optional === false && defaultValue === undefined,
      },
      // An enum has no control here, so inferControls picks radio or select as for every renderer.
      ...(slot || callable || element
        ? { control: false }
        : enumValues
          ? {}
          : {
              control: {
                type:
                  type?.type === 'string'
                    ? 'text'
                    : type?.type === 'number'
                      ? 'number'
                      : type?.type === 'boolean'
                        ? 'boolean'
                        : 'object',
              },
            }),
      ...(enumValues ? { options: enumValues } : {}),
      table: {
        type: { summary: typeSummary },
        defaultValue: { summary: defaultValue },
        category: slot
          ? 'slots'
          : callable && /^on[A-Z]|^on[a-z]+$/.test(prop.name)
            ? 'events'
            : 'properties',
        ...(Object.keys(jsDocTags).length > 0 ? { jsDocTags } : {}),
        ...(bound ? { disable: true } : {}),
      },
    };
  }
  for (const [category, members] of [
    ['events', docgen.events],
    ['slots', docgen.slots],
  ] as const) {
    for (const member of members ?? []) {
      argTypes[`${category === 'events' ? 'event' : 'slot'}_${member.name}`] = {
        name: member.name,
        description: member.description,
        control: false,
        ...(category === 'events' ? { action: member.name } : {}),
        table: { category, type: { summary: member.typeText } },
      };
    }
  }
  return argTypes;
}
