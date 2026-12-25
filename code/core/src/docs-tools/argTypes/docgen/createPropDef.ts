import { convert } from '../convert/index.ts';
import type { JsDocParsingResult } from '../jsdocParser.ts';
import { createSummaryValue } from '../utils.ts';
import type { JsDocParam, JsDocTags, PropDefaultValue } from './PropDef.ts';
import { createFlowPropDef } from './flow/createPropDef.ts';
import { createTsPropDef } from './typeScript/createPropDef.ts';
import type { DocgenInfo, DocgenPropDefaultValue, DocgenType, PropDef } from './types.ts';
import { TypeSystem } from './types.ts';
import { isDefaultValueBlacklisted } from './utils/defaultValue.ts';

export type PropDefFactory = (
  propName: string,
  docgenInfo: DocgenInfo,
  jsDocParsingResult?: JsDocParsingResult
) => PropDef;

function createType(type: DocgenType) {
  // A type could be null if a defaultProp has been provided without a type definition.
  return type != null ? createSummaryValue(type.name) : null;
}

// A heuristic to tell if a defaultValue comes from RDT
function isReactDocgenTypescript(defaultValue: DocgenPropDefaultValue) {
  const { computed, func } = defaultValue;
  return typeof computed === 'undefined' && typeof func === 'undefined';
}

function isStringValued(type?: DocgenType) {
  if (!type) {
    return false;
  }

  if (type.name === 'string') {
    return true;
  }

  if (type.name === 'enum') {
    return (
      Array.isArray(type.value) &&
      type.value.every(
        ({ value: tv }) => typeof tv === 'string' && tv[0] === '"' && tv[tv.length - 1] === '"'
      )
    );
  }
  return false;
}

function isQuotedStringLiteral(value: string) {
  return /^(['"]).*\1$/s.test(value);
}

function createDefaultValue(
  defaultValue: DocgenPropDefaultValue,
  type: DocgenType
): PropDefaultValue | null {
  if (defaultValue != null) {
    const { value } = defaultValue;

    if (!isDefaultValueBlacklisted(value)) {
      // Work around a bug in `react-docgen-typescript-loader`, which returns 'string' for a string
      // default, instead of "'string'" -- which is incorrect
      if (
        isReactDocgenTypescript(defaultValue) &&
        isStringValued(type) &&
        !isQuotedStringLiteral(value)
      ) {
        return createSummaryValue(JSON.stringify(value));
      }

      return createSummaryValue(value);
    }
  }

  return null;
}

function createBasicPropDef(name: string, type: DocgenType, docgenInfo: DocgenInfo): PropDef {
  const { description, required, defaultValue } = docgenInfo;

  return {
    name,
    type: createType(type),
    required,
    description,
    defaultValue: createDefaultValue(defaultValue, type),
  };
}

/**
 * Converts pre-extracted JSDoc block tags (raw tag text keyed by tag name, as
 * produced by server-side docgen) into the shape the args table renders.
 * TypeScript strips the `{type}` part, so a `@param` value looks like
 * `event - React's original event.`
 */
function parsePreExtractedJsDocTags(
  jsDocTags: Record<string, string[]> | undefined
): JsDocTags | undefined {
  if (!jsDocTags) {
    return undefined;
  }

  const params = ['param', 'arg', 'argument']
    .flatMap((tag) => jsDocTags[tag] ?? [])
    .flatMap((value): JsDocParam[] => {
      const match = value.trim().match(/^(\S+)(?:\s+-?\s*([\s\S]*))?$/);
      if (!match || match[1] === '-') {
        return [];
      }
      const description = match[2]?.trim();
      return [{ name: match[1].replace(/[\.-]$/, ''), description: description || null }];
    });

  const returns = jsDocTags.returns?.[0] ?? jsDocTags.return?.[0];
  const deprecated = jsDocTags.deprecated?.[0]?.trim();

  const value: JsDocTags = {
    ...(params.length > 0 ? { params } : {}),
    ...(returns !== undefined ? { returns: { description: returns.trim() || null } } : {}),
    ...(deprecated ? { deprecated } : {}),
  };

  return Object.keys(value).length > 0 ? value : undefined;
}

function applyJsDocResult(
  propDef: PropDef,
  jsDocParsingResult?: JsDocParsingResult,
  docgenInfo?: DocgenInfo
): PropDef {
  // Tags parsed from a raw JSDoc description win; pre-extracted tags fill the
  // gaps for docgen engines that strip tags from the description.
  const preExtracted = parsePreExtractedJsDocTags(docgenInfo?.jsDocTags);

  if (jsDocParsingResult?.includesJsDoc) {
    const { description, extractedTags } = jsDocParsingResult;

    if (description != null) {
      propDef.description = jsDocParsingResult.description;
    }

    const value: JsDocTags & { ignore?: boolean } = {
      params:
        extractedTags?.params?.map((x): JsDocParam => ({
          name: x.getPrettyName(),
          description: x.description,
        })) ??
        preExtracted?.params ??
        null,
      deprecated: extractedTags?.deprecated ?? preExtracted?.deprecated ?? null,
      returns: extractedTags?.returns ?? preExtracted?.returns ?? null,
      ignore: extractedTags?.ignore ?? false,
    };

    if (Object.values(value).filter(Boolean).length > 0) {
      propDef.jsDocTags = value;
    }
  } else if (preExtracted) {
    propDef.jsDocTags = preExtracted;
  }

  return propDef;
}

export const javaScriptFactory: PropDefFactory = (propName, docgenInfo, jsDocParsingResult) => {
  const propDef = createBasicPropDef(propName, docgenInfo.type, docgenInfo);
  propDef.sbType = convert(docgenInfo);

  return applyJsDocResult(propDef, jsDocParsingResult, docgenInfo);
};

export const tsFactory: PropDefFactory = (propName, docgenInfo, jsDocParsingResult) => {
  const propDef = createTsPropDef(propName, docgenInfo);
  propDef.sbType = convert(docgenInfo);

  return applyJsDocResult(propDef, jsDocParsingResult, docgenInfo);
};

export const flowFactory: PropDefFactory = (propName, docgenInfo, jsDocParsingResult) => {
  const propDef = createFlowPropDef(propName, docgenInfo);
  propDef.sbType = convert(docgenInfo);

  return applyJsDocResult(propDef, jsDocParsingResult, docgenInfo);
};

export const unknownFactory: PropDefFactory = (propName, docgenInfo, jsDocParsingResult) => {
  const propDef = createBasicPropDef(propName, { name: 'unknown' }, docgenInfo);

  return applyJsDocResult(propDef, jsDocParsingResult, docgenInfo);
};

export const getPropDefFactory = (typeSystem: TypeSystem): PropDefFactory => {
  switch (typeSystem) {
    case TypeSystem.JAVASCRIPT:
      return javaScriptFactory;
    case TypeSystem.TYPESCRIPT:
      return tsFactory;
    case TypeSystem.FLOW:
      return flowFactory;
    default:
      return unknownFactory;
  }
};
