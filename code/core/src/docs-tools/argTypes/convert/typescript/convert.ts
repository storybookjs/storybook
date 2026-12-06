import { UnknownArgTypesError } from 'storybook/internal/preview-errors';
import type { SBType } from 'storybook/internal/types';

import { parseLiteral } from '../utils.ts';
import type { TSSigType, TSType } from './types.ts';

// Type guards for narrowing TSType discriminant unions
type TSLiteralType = Extract<TSType, { name: 'literal' }>;
type TSUndefinedType = Extract<TSType, { name: 'undefined' }>;
type TSNullType = Extract<TSType, { name: 'null' }>;
type TSArrayLikeType = Extract<TSType, { name: 'Array' | 'tuple' }>;

const isLiteral = (type: TSType): type is TSLiteralType => type.name === 'literal';
const isUndefined = (type: TSType): type is TSUndefinedType => type.name === 'undefined';
const isNull = (type: TSType): type is TSNullType => type.name === 'null';
const isArrayLike = (type: TSType): type is TSArrayLikeType =>
  type.name === 'Array' || type.name === 'tuple';

const convertSig = (type: TSSigType): SBType => {
  switch (type.type) {
    case 'function':
      return { name: 'function' };
    case 'object':
      const values: any = {};
      type.signature.properties.forEach((prop) => {
        values[prop.key] = convert(prop.value);
      });
      return {
        name: 'object',
        value: values,
      };
    default:
      throw new UnknownArgTypesError({ type, language: 'Typescript' });
  }
};

export const convert = (type: TSType): SBType => {
  const { name, raw } = type;
  const base: Pick<SBType, 'raw'> = {};

  if (typeof raw !== 'undefined') {
    base.raw = raw;
  }
  switch (type.name) {
    case 'string':
    case 'number':
    case 'symbol':
    case 'boolean': {
      return { ...base, name: type.name };
    }
    case 'Array': {
      // `SBArrayType` has one element type; `react-docgen` lists the one element of `X[]`.
      const [element] = type.elements;
      // Without an element (e.g. a bare `Array`), the element type is unknown.
      return {
        ...base,
        name: 'array',
        value: element ? convert(element) : { name: 'other', value: 'unknown' },
      };
    }
    case 'tuple': {
      // A tuple is an array with a fixed length, so it gets the array control too. Its elements
      // differ, so the element type is `other`.
      return { ...base, name: 'array', value: { name: 'other', value: raw ?? 'tuple' } };
    }
    case 'signature':
      return { ...base, ...convertSig(type) };
    case 'union': {
      const nonUndefinedElements = type.elements.filter((element) => !isUndefined(element));

      // A nullable array, such as `string[] | null`, is shown as the array itself.
      const nonNullishElements = nonUndefinedElements.filter((element) => !isNull(element));
      if (nonNullishElements.length === 1 && isArrayLike(nonNullishElements[0])) {
        return { ...convert(nonNullishElements[0]), ...base };
      }

      // `undefined` members (typically from optional props) are dropped from the options,
      // while `null` members (emitted by react-docgen as `{ name: 'null' }`, not as literals)
      // are kept as a selectable `null` option. At least one literal is required so that
      // e.g. `string | null` is not misclassified as an enum.
      const isLiteralEnum =
        nonUndefinedElements.some(isLiteral) &&
        nonUndefinedElements.every((element) => isLiteral(element) || isNull(element));

      if (isLiteralEnum) {
        return {
          ...base,
          name: 'enum',
          value: nonUndefinedElements.map((element) =>
            isLiteral(element) ? parseLiteral(element.value) : null
          ),
        };
      }
      return { ...base, name: type.name, value: type.elements.map(convert) };
    }
    case 'intersection':
      return { ...base, name: type.name, value: type.elements.map(convert) };
    default:
      return { ...base, name: 'other', value: name };
  }
};
