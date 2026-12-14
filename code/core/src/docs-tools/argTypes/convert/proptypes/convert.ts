import type { SBType } from 'storybook/internal/types';

import { mapValues } from 'es-toolkit/object';

import { isOpenStringMember, isStringLiteralValue, parseLiteral } from '../utils.ts';
import type { PTType } from './types.ts';

const SIGNATURE_REGEXP = /^\(.*\) => /;

export const convert = (type: PTType): SBType | any => {
  const { name, raw, computed, value } = type;
  const base: any = {};

  if (typeof raw !== 'undefined') {
    base.raw = raw;
  }

  switch (name) {
    case 'enum': {
      // A `T | (string & {})` union arrives as an enum with an open string member;
      // it accepts any string, so it is a text control rather than a closed list.
      // Mixed members like `42` keep the enum so numeric options stay intact.
      if (
        !computed &&
        Array.isArray(value) &&
        value.some((v: PTType) => typeof v.value === 'string' && isOpenStringMember(v.value)) &&
        value.every(
          (v: PTType) =>
            (typeof v.value === 'string' && isOpenStringMember(v.value)) ||
            (typeof v.value === 'string' && isStringLiteralValue(v.value))
        )
      ) {
        return { ...base, name: 'string' };
      }
      if (computed) {
        return { ...base, name, value };
      }
      const values: ReturnType<typeof parseLiteral>[] = value.map((v: PTType) =>
        parseLiteral(v.value)
      );
      // react-docgen-typescript lists `null` first; every other producer offers it last.
      return {
        ...base,
        name,
        value: [...values.filter((v) => v !== null), ...values.filter((v) => v === null)],
      };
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
