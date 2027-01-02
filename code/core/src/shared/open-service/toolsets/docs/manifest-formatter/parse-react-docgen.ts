/**
 * The single implementation of react-docgen prop parsing, shared by the dev server and the hosted
 * `@storybook/mcp` package, which bundles this entry. Core does not depend on `react-docgen` /
 * `react-docgen-typescript`, so the type-only imports are the structural subsets the parsers
 * actually read rather than those packages' own types.
 */

import { joinEnumMembers } from '../../../../../docs-tools/argTypes/utils.ts';

export type ParsedDocgen = {
  tags?: Record<string, string[]>;
  props: Record<
    string,
    {
      description?: string;
      jsDocTags?: Record<string, string[]>;
      type?: string;
      defaultValue?: string;
      required?: boolean;
    }
  >;
  typeParams?: string;
  hiddenProps?: { fileName: string; types: string[]; count: number }[];
};

/** Structural subset of react-docgen's `tsType` / `type` prop descriptor field. */
type TsType = {
  name?: string;
  raw?: string;
  value?: string;
  type?: string;
  elements?: TsType[];
  signature?: {
    arguments?: Array<{ name: string; type?: TsType }>;
    return?: TsType;
    properties?: Array<{ key: unknown; value?: TsType & { required?: boolean } }>;
  };
};

/** Structural subset of react-docgen's `Documentation` output. */
type Documentation = {
  props?: Record<
    string,
    {
      description?: string;
      required?: boolean;
      tsType?: TsType;
      type?: TsType;
      defaultValue?: { value?: string } | null;
    }
  >;
};

type PropDescriptor = NonNullable<Documentation['props']>[string];

type DocgenProp = {
  description?: string;
  required?: boolean;
  type?: { name?: string; declared?: string; raw?: string; value?: { value: string }[] };
  defaultValue?: { value?: string } | null;
};

/** Structural subset of react-docgen-typescript's `ComponentDoc` output. */
type ComponentDoc = {
  tags?: Record<string, unknown>;
  props?: Record<string, DocgenProp>;
};

// RDT's enum payload carries both `raw` and a `value` array of literal members. For a
// named-alias enum (`type Size = 'small' | 'medium' | 'large'`), `raw` holds only the alias
// name ('Size'), so prefer the expanded members — for an inline union they join back to the
// exact string `raw` already holds (issue #35778).
const docgenTypeString = (propType?: {
  name?: string;
  raw?: string;
  value?: { value: string }[];
}): string | undefined => {
  const members = (propType?.value ?? []).map((member) => member.value);
  if (members.length > 0) {
    return joinEnumMembers(members);
  }
  return propType?.raw ?? propType?.name;
};

// Storybook's `reactComponentMeta` payload extends the same prop shape with per-prop `jsDocTags`
// and component-level `hiddenProps` / `typeParams`.
type ComponentDocLike = Pick<ComponentDoc, 'tags'> &
  Pick<ParsedDocgen, 'hiddenProps' | 'typeParams'> & {
    props?: Record<string, DocgenProp & { jsDocTags?: Record<string, unknown> }>;
  };

// Serialize a react-docgen tsType into a TypeScript-like string when raw is not available
function serializeTsType(tsType: PropDescriptor['tsType']): string | undefined {
  if (!tsType) return undefined;
  // Prefer raw if provided
  if ('raw' in tsType && typeof tsType.raw === 'string' && tsType.raw.trim().length > 0) {
    return tsType.raw;
  }

  if (!tsType.name) return undefined;

  if ('elements' in tsType) {
    const serializeElements = () =>
      (tsType.elements ?? []).map((el: any) => serializeTsType(el) ?? 'unknown');

    switch (tsType.name) {
      case 'union':
        return serializeElements().join(' | ');
      case 'intersection':
        return serializeElements().join(' & ');
      case 'Array': {
        const inner = serializeTsType((tsType.elements ?? [])[0]) ?? 'unknown';
        return `${inner}[]`;
      }
      case 'tuple':
        return `[${serializeElements().join(', ')}]`;
    }
  }
  if ('value' in tsType && tsType.name === 'literal') {
    return tsType.value;
  }
  if ('signature' in tsType && tsType.name === 'signature') {
    if (tsType.type === 'function') {
      const args = (tsType.signature?.arguments ?? []).map((a: any) => {
        const argType = serializeTsType(a.type) ?? 'any';
        return `${a.name}: ${argType}`;
      });
      const ret = serializeTsType(tsType.signature?.return) ?? 'void';
      return `(${args.join(', ')}) => ${ret}`;
    }
    if (tsType.type === 'object') {
      const props = (tsType.signature?.properties ?? []).map((p) => {
        const req: boolean = Boolean(p.value?.required);
        const propType = serializeTsType(p.value) ?? 'any';
        return `${p.key as string}${req ? '' : '?'}: ${propType}`;
      });
      return `{ ${props.join('; ')} }`;
    }
    return 'unknown';
  }
  // Default case (Generic like Item<TMeta>)
  if ('elements' in tsType) {
    const inner = (tsType.elements ?? []).map((el) => serializeTsType(el) ?? 'unknown');
    if (inner.length > 0) return `${tsType.name}<${inner.join(', ')}>`;
  }

  return tsType.name;
}

export const parseReactDocgen = (reactDocgen: Documentation): ParsedDocgen => {
  const props: Record<string, any> = (reactDocgen as any)?.props ?? {};
  return {
    props: Object.fromEntries(
      Object.entries(props).map(([propName, prop]) => [
        propName,
        {
          description: prop.description,
          type: serializeTsType(prop.tsType ?? prop.type),
          defaultValue: prop.defaultValue?.value,
          required: prop.required,
        },
      ])
    ),
  };
};

/**
 * Parse react-docgen-typescript output into the same simplified ParsedDocgen format.
 * RDT uses flat type strings (prop.type.name / prop.type.raw) instead of react-docgen's
 * nested tsType structure, so no serialization is needed.
 */
const tagValues = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap(tagValues);
  }
  if (value === null || value === undefined) {
    return [''];
  }
  return [typeof value === 'object' ? JSON.stringify(value) : String(value)];
};

const normalizeTagMap = (tags: Record<string, unknown> | undefined): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(tags ?? {}).map(([tagName, value]) => [tagName, tagValues(value)])
  );

const parseComponentDocLike = (
  componentDoc: ComponentDocLike,
  options: { includePropJsDocTags?: boolean } = {}
): ParsedDocgen => {
  const props = componentDoc.props ?? {};
  const tags = normalizeTagMap(componentDoc.tags);
  const parsedDocgen: ParsedDocgen = {
    props: Object.fromEntries(
      Object.entries(props).map(([propName, prop]) => {
        const jsDocTags = options.includePropJsDocTags
          ? normalizeTagMap(prop.jsDocTags)
          : undefined;
        return [
          propName,
          {
            description: prop.description || undefined,
            ...(jsDocTags && Object.keys(jsDocTags).length > 0 ? { jsDocTags } : {}),
            // RDT uses prop.type.name as a flat string (e.g. "() => void", "{ id: string }")
            // For enums, prefer prop.type.raw which has the full union; for a named-alias enum
            // raw only holds the alias name, so use the expanded members instead (issue #35778)
            type: (componentDoc.typeParams && prop.type?.declared) || docgenTypeString(prop.type),
            defaultValue: prop.defaultValue?.value,
            required: prop.required,
          },
        ];
      })
    ),
  };

  if (Object.keys(tags).length > 0) {
    parsedDocgen.tags = tags;
  }
  const { hiddenProps, typeParams } = componentDoc;
  if (typeof typeParams === 'string' && typeParams) {
    parsedDocgen.typeParams = typeParams;
  }
  if (
    Array.isArray(hiddenProps) &&
    hiddenProps.every(
      (hidden) =>
        typeof hidden?.fileName === 'string' &&
        Array.isArray(hidden.types) &&
        hidden.types.every((type) => typeof type === 'string') &&
        typeof hidden.count === 'number'
    )
  ) {
    parsedDocgen.hiddenProps = hiddenProps;
  }

  return parsedDocgen;
};

export const parseReactDocgenTypescript = (reactDocgenTypescript: ComponentDoc): ParsedDocgen =>
  parseComponentDocLike(reactDocgenTypescript);

export const parseReactComponentMeta = (reactComponentMeta: ComponentDocLike): ParsedDocgen =>
  parseComponentDocLike(reactComponentMeta, { includePropJsDocTags: true });

const SKIPPED_PROP_JSDOC_TAG_NAMES = new Set(['default', 'defaultValue', 'type', 'ignore']);

/** Formats non-default per-prop JSDoc tags as `@tag value` lines for prop docblocks. */
export function formatPropJsDocTags(jsDocTags: Record<string, string[]> | undefined): string[] {
  if (!jsDocTags) {
    return [];
  }

  const lines: string[] = [];
  for (const [tagName, values] of Object.entries(jsDocTags)) {
    if (SKIPPED_PROP_JSDOC_TAG_NAMES.has(tagName)) {
      continue;
    }
    for (const value of values) {
      const trimmed = value.trim();
      if (!trimmed) {
        lines.push(`@${tagName}`);
      } else if (trimmed.includes('\n')) {
        lines.push(`@${tagName}`, ...trimmed.split('\n'));
      } else {
        lines.push(`@${tagName} ${trimmed}`);
      }
    }
  }
  return lines;
}

export function formatPropDocLines(
  prop: Pick<ParsedDocgen['props'][string], 'description' | 'jsDocTags'> | undefined
): string[] {
  const description = prop?.description?.trim();
  const tagLines = formatPropJsDocTags(prop?.jsDocTags);
  return [...(description ? description.split('\n') : []), ...tagLines];
}
