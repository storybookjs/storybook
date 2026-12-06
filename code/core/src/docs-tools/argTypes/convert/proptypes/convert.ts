import type { SBType } from 'storybook/internal/types';

import { mapValues } from 'es-toolkit/object';

import { parseLiteral } from '../utils.ts';
import type { PTType } from './types.ts';

const SIGNATURE_REGEXP = /^\(.*\) => /;

const OPENING_BRACKETS = '([{<';
const CLOSING_BRACKETS = ')]}>';
const QUOTES = `'"\``;
const SCALAR_NAMES = ['string', 'number', 'boolean', 'symbol'];

/**
 * Returns, for each character of a type name, how deeply it is nested in brackets and string
 * literals once that character is read. The `>` of `=>` is not a bracket.
 */
const getNestingDepths = (name: string): number[] => {
  const depths: number[] = [];
  let depth = 0;
  let quote: string | undefined;

  for (let index = 0; index < name.length; index += 1) {
    const char = name[index];

    if (quote) {
      if (char === '\\') {
        depths.push(depth);
        index += 1;
      } else if (char === quote) {
        quote = undefined;
        depth -= 1;
      }
    } else if (QUOTES.includes(char)) {
      quote = char;
      depth += 1;
    } else if (OPENING_BRACKETS.includes(char)) {
      depth += 1;
    } else if (CLOSING_BRACKETS.includes(char) && name[index - 1] !== '=') {
      depth -= 1;
    }

    depths.push(depth);
  }

  return depths;
};

/** Splits a type name on a separator outside brackets and strings, for example `A | B<C | D>`. */
const splitTopLevel = (name: string, separator: string): string[] => {
  const depths = getNestingDepths(name);
  const parts: string[] = [];
  let start = 0;

  for (let index = 0; index < name.length; index += 1) {
    if ((depths[index - 1] ?? 0) === 0 && name.startsWith(separator, index)) {
      parts.push(name.slice(start, index).trim());
      start = index + separator.length;
      index += separator.length - 1;
    }
  }

  return [...parts, name.slice(start).trim()];
};

/** Whether the bracket that opens `name` is the one that closes it. */
const isWrappedIn = (name: string, open: string, close: string) => {
  const depths = getNestingDepths(name);

  return (
    name.startsWith(open) &&
    name.endsWith(close) &&
    depths.every((depth, index) => (index === depths.length - 1 ? depth === 0 : depth > 0))
  );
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
      ['|', '&', '=>'].every((separator) => splitTopLevel(typeName, separator).length === 1) &&
      typeName.slice(0, -2);

  if (!element) {
    return undefined;
  }

  const unwrapped = isWrappedIn(element, '(', ')') ? element.slice(1, -1) : element;

  return { name: 'array', value: convertTypeName(unwrapped.trim()) };
};

/** Converts a TypeScript type name, which is not a PropTypes type, such as an array element. */
const convertTypeName = (name: string): SBType =>
  convertArrayTypeName(name) ??
  (SCALAR_NAMES.includes(name) ? ({ name } as SBType) : { name: 'other', value: name });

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
      const arrayType = name && convertArrayTypeName(name);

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
