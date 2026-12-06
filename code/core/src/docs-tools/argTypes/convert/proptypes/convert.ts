import type { SBType } from 'storybook/internal/types';

import { mapValues } from 'es-toolkit/object';

import { parseLiteral } from '../utils.ts';
import type { PTType } from './types.ts';

const SIGNATURE_REGEXP = /^\(.*\) => /;

const OPENING_BRACKETS = '([{<';
const CLOSING_BRACKETS = ')]}>';

/** Splits a type name on a separator that is not inside brackets, for example `A | B<C | D>`. */
const splitTopLevel = (name: string, separator: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < name.length; index += 1) {
    const char = name[index];

    if (OPENING_BRACKETS.includes(char)) {
      depth += 1;
    } else if (CLOSING_BRACKETS.includes(char) && name[index - 1] !== '=') {
      depth -= 1;
    } else if (depth === 0 && name.startsWith(separator, index)) {
      parts.push(name.slice(start, index).trim());
      start = index + separator.length;
    }
  }

  return [...parts, name.slice(start).trim()];
};

/** Whether the bracket opened at the start of `name` is closed at its end. */
const isWrappedIn = (name: string, open: string, close: string) => {
  if (!name.startsWith(open) || !name.endsWith(close)) {
    return false;
  }

  let depth = 0;

  for (let index = 0; index < name.length; index += 1) {
    const char = name[index];

    if (OPENING_BRACKETS.includes(char)) {
      depth += 1;
    } else if (CLOSING_BRACKETS.includes(char) && name[index - 1] !== '=') {
      depth -= 1;

      if (depth === 0) {
        return index === name.length - 1;
      }
    }
  }

  return false;
};

/**
 * React-docgen-typescript passes TypeScript types as their names, such as `string[]` or
 * `readonly string[] | null`. Returns the array type that such a name describes, if any.
 */
const convertArrayTypeName = (name: string): SBType | undefined => {
  const nonNullable = splitTopLevel(name, '|').filter(
    (part) => part !== 'null' && part !== 'undefined'
  );

  if (nonNullable.length !== 1) {
    return undefined;
  }

  const typeName = nonNullable[0].replace(/^readonly\s+/, '');

  if (isWrappedIn(typeName, '[', ']')) {
    return { name: 'array', value: { name: 'other', value: typeName } };
  }

  const genericArray = /^(?:Readonly)?Array</.exec(typeName);
  const element = genericArray
    ? isWrappedIn(typeName.slice(genericArray[0].length - 1), '<', '>') &&
      typeName.slice(genericArray[0].length, -1)
    : typeName.endsWith('[]') &&
      splitTopLevel(typeName, '|').length === 1 &&
      splitTopLevel(typeName, '&').length === 1 &&
      splitTopLevel(typeName, '=>').length === 1 &&
      typeName.slice(0, -2);

  if (!element) {
    return undefined;
  }

  const unwrapped = isWrappedIn(element, '(', ')') ? element.slice(1, -1) : element;

  return { name: 'array', value: convert({ name: unwrapped.trim() }) };
};

export const convert = (type: PTType): SBType | any => {
  const { name, raw, computed, value } = type;
  const base: any = {};

  if (typeof raw !== 'undefined') {
    base.raw = raw;
  }

  switch (name) {
    case 'enum': {
      const values = computed ? value : value.map((v: PTType) => parseLiteral(v.value));
      return { ...base, name, value: values };
    }
    case 'string':
    case 'number':
    case 'symbol':
      return { ...base, name };
    case 'func':
      return { ...base, name: 'function' };
    case 'bool':
    case 'boolean':
      return { ...base, name: 'boolean' };
    case 'arrayOf':
    case 'array':
      return { ...base, name: 'array', value: value && convert(value as PTType) };
    case 'object':
      return { ...base, name };
    case 'objectOf':
      return { ...base, name, value: convert(value as PTType) };
    case 'shape':
    case 'exact':
      const values = mapValues(value, (field) => convert(field));
      return { ...base, name: 'object', value: values };
    case 'union':
      return { ...base, name: 'union', value: value.map((v: PTType) => convert(v)) };
    case 'instanceOf':
    case 'element':
    case 'elementType':
    default: {
      const arrayType = name && !SIGNATURE_REGEXP.test(name) && convertArrayTypeName(name);

      if (arrayType) {
        return { ...base, ...arrayType };
      }

      if (name?.indexOf('|') > 0) {
        // react-docgen-typescript-plugin doesn't always produce enum-like unions
        // (like if a user has turned off shouldExtractValuesFromUnion) so here we
        // try to recover and construct one.
        try {
          const literalValues = name.split('|').map((v: string) => JSON.parse(v));
          return { ...base, name: 'enum', value: literalValues };
        } catch (err) {
          // fall through
        }
      }
      const otherVal = value ? `${name}(${value})` : name;
      const otherName = SIGNATURE_REGEXP.test(name) ? 'function' : 'other';

      return { ...base, name: otherName, value: otherVal };
    }
  }
};
