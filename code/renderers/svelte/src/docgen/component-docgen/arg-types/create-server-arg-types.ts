import type { SBType, StrictArgTypes } from 'storybook/internal/types';

import type { Docgen, Type } from '../svelte2tsx/generate-docgen.ts';

/** Prints a type with `null` last, as it is usually declared, or without it for an `other` value. */
function summary(type: Type | undefined, withNull = true): string | undefined {
  if (!type) {
    return undefined;
  }
  if ('text' in type) {
    return type.text;
  }
  if ('types' in type) {
    const members = type.types
      .filter((member) => member.type !== 'null')
      .map((member) => summary(member, withNull));
    const nullable = withNull && type.types.some((member) => member.type === 'null');
    return [...members, ...(nullable ? ['null'] : [])].join(type.type === 'union' ? ' | ' : ' & ');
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
      return { name: 'other', value: summary(type, false) ?? 'unknown' };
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

/**
 * The options of a literal union, with `null` last when the type allows it. A nullable boolean
 * offers all three values, since a switch cannot reach `null`.
 */
function selectableValues(
  declared: Type | undefined,
  type: Type | undefined
): (string | number | boolean | null)[] | undefined {
  const nullable =
    declared?.type === 'union' && declared.types.some((member) => member.type === 'null');
  if (nullable && type?.type === 'boolean') {
    return [true, false, null];
  }
  const members = type?.type === 'union' ? type.types : nullable && type ? [type] : [];
  const values = members.flatMap((member) =>
    member.type === 'literal' && typeof member.value !== 'boolean' ? [member.value] : []
  );
  if (values.length === 0 || values.length !== members.length) {
    return undefined;
  }
  return nullable ? [...values, null] : values;
}

function withoutNullish(type: Type | undefined): Type | undefined {
  if (type?.type !== 'union') return type;
  const members = type.types.filter(
    (member) => member.type !== 'null' && member.type !== 'undefined'
  );
  return members.length === 1 ? members[0] : { ...type, types: members };
}

export function createServerArgTypes(docgen: Docgen): StrictArgTypes {
  const argTypes: StrictArgTypes = {};
  for (const prop of docgen.props) {
    const typeSummary = summary(prop.type);
    const type = withoutNullish(prop.type);
    const slot = /^Snippet(?:<|$)/.test(prop.typeText ?? '');
    const callable =
      type?.type === 'function' ||
      (type?.type === 'union' && type.types.some((member) => member.type === 'function'));
    const enumValues = selectableValues(prop.type, type);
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
      ...(slot || callable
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
