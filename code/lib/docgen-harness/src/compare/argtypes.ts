import type { SBType } from '../../../../core/src/csf/SBType.ts';
import type { StrictArgTypes, StrictInputType } from '../../../../core/src/csf/story.ts';
import { deepEqual } from './deep-equal.ts';
import type { Violation } from './types.ts';

const LEGACY_MANIFEST_RUNTIME_SCALARS = new Set<SBType['name']>([
  'boolean',
  'date',
  'number',
  'string',
]);
const STRICT_LEGACY_MANIFEST_RUNTIME_SCALARS = new Set<SBType['name']>([
  'boolean',
  'number',
  'string',
]);

export interface CompareArgTypesOptions {
  /** Waive the legacy Angular pipeline's invented defaults, which must not be ratcheted. */
  legacyBaseline?: boolean;
  /**
   * The legacy web-components runtime keyed args by member name and recorded `void` for events, so a
   * same-name candidate under another key is a re-keying and `void` is an unresolved stub.
   */
  legacyManifestRuntime?: boolean;
  /** Also gate `table.type.summary` text and the `required` flag, for a same-engine baseline. */
  strictTable?: boolean;
  /** Baseline args whose loss is accepted, e.g. members the manifest marks private or static. */
  waivedArgs?: ReadonlySet<string>;
}

/**
 * Report every way the candidate argTypes document less than the baseline.
 *
 * The comparator deliberately passes description and default CONTENT changes, `table.category`,
 * `control`, `action`, per-arg `jsDocTags`, added args, enum supersets, and a boolean that becomes a
 * `true` / `false` enum: those are
 * engine-specific vocabulary, reviewed through the byte-exact snapshot diffs instead.
 */
export function compareArgTypes(
  baseline: StrictArgTypes,
  candidate: StrictArgTypes,
  options: CompareArgTypesOptions = {}
): Violation[] {
  if (options.legacyManifestRuntime === true && options.legacyBaseline !== true) {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error('legacyManifestRuntime may only waive legacy baselines');
  }

  const violations: Violation[] = [];
  for (const [arg, baseEntry] of Object.entries(baseline)) {
    // ES-private `#member`s are inaccessible outside their class; legacy Compodoc records them
    // anyway, and the modern extractor only surfaces them under `propsTable: 'all'`. Their loss
    // never gates.
    if (arg.startsWith('#') || options.waivedArgs?.has(arg) === true) {
      continue;
    }
    const candidateEntry =
      (candidate[arg] as StrictInputType | undefined) ??
      (options.legacyManifestRuntime === true
        ? findSameNamedCandidate(arg, baseEntry, candidate)
        : undefined);
    if (candidateEntry === undefined) {
      violations.push({
        arg,
        kind: 'lost-arg',
        message: 'recorded in the baseline but missing from the candidate',
      });
      continue;
    }
    if (
      normalizeDescription(baseEntry.description) !== undefined &&
      normalizeDescription(candidateEntry.description) === undefined
    ) {
      violations.push({
        arg,
        kind: 'lost-description',
        message: 'the baseline records a description but the candidate has none',
      });
    }
    if (
      hasDefaultValue(baseEntry, options.legacyBaseline === true) &&
      // The waiver is one-sided: a modern candidate records `false`/`null` deliberately, so reading
      // those as absent here would manufacture lost-default findings for genuinely-defaulted args.
      !hasDefaultValue(candidateEntry)
    ) {
      violations.push({
        arg,
        kind: 'lost-default',
        message: `the baseline records a default value (${describeDefault(baseEntry)}) but the candidate has none`,
      });
    }
    violations.push(...compareTypeSummary(arg, baseEntry, candidateEntry, options));
    violations.push(...compareRequired(arg, baseEntry, candidateEntry, options));
    // Recorded corpora violate the SBType contract; normalize once here so the comparison below
    // (and everything it calls) can trust the discriminated union.
    const baseType = baseEntry.type == null ? undefined : normalizeRecordedType(baseEntry.type);
    const candidateType =
      candidateEntry.type == null ? undefined : normalizeRecordedType(candidateEntry.type);
    if (baseType != null) {
      if (candidateType == null) {
        violations.push({
          arg,
          kind: 'lost-type',
          message: `the baseline records type ${printType(baseType)} but the candidate has none`,
        });
      } else if (
        !typeCurrentOrBetter(baseType, candidateType, options.legacyManifestRuntime === true)
      ) {
        violations.push({
          arg,
          kind: 'type-fidelity',
          message: `type fidelity decreased or changed laterally: baseline ${printType(baseType)}, candidate ${printType(candidateType)}`,
        });
      }
    }
  }
  return violations;
}

const normalizeDescription = (description: unknown): string | undefined => {
  if (typeof description !== 'string') {
    return undefined;
  }
  const trimmed = description.trim();
  return trimmed === '' ? undefined : trimmed;
};

/**
 * Whether an arg records a default value.
 *
 * `legacyBaseline` waives the defaults the legacy Angular extractor invents, so pass it only for an
 * entry that pipeline recorded.
 */
export const hasDefaultValue = (entry: StrictInputType, legacyBaseline = false): boolean =>
  entry.defaultValue !== undefined ||
  isRecordedSummary(entry.table?.defaultValue?.summary, legacyBaseline);

// The legacy Angular extractor invents `NaN` and `false` defaults for members that have none, and a
// JSON round-trip writes that `NaN` as `null`. A legacy baseline cannot tell those apart from real
// defaults, so it waives all three; a candidate that stops inventing them loses nothing.
const isRecordedSummary = (summary: unknown, legacyBaseline: boolean): boolean => {
  if (summary === undefined) {
    return false;
  }
  if (!legacyBaseline) {
    return true;
  }
  return (
    summary !== null && summary !== false && !(typeof summary === 'number' && Number.isNaN(summary))
  );
};

// `table.type` is loosely typed upstream and a recorded corpus can carry anything in it, hence the
// unknown-safe reads.
function compareTypeSummary(
  arg: string,
  baseEntry: StrictInputType,
  candidateEntry: StrictInputType,
  options: CompareArgTypesOptions
): Violation[] {
  const violations: Violation[] = [];
  const baseTableType = (baseEntry.table?.type ?? {}) as Record<string, unknown>;
  const candidateTableType = (candidateEntry.table?.type ?? {}) as Record<string, unknown>;
  const baseSummary = recordedTypeSummary(baseTableType.summary);
  const candidateSummary = recordedTypeSummary(candidateTableType.summary);
  if (baseSummary !== undefined && candidateSummary === undefined) {
    violations.push({
      arg,
      kind: 'lost-summary',
      message: `the baseline records table.type.summary ${JSON.stringify(baseSummary)} but the candidate has none`,
    });
  } else if (
    options.strictTable === true &&
    baseSummary !== undefined &&
    candidateSummary !== undefined &&
    baseSummary !== candidateSummary
  ) {
    violations.push({
      arg,
      kind: 'changed-summary',
      message: `table.type.summary changed: baseline ${JSON.stringify(baseSummary)}, candidate ${JSON.stringify(candidateSummary)}`,
    });
  }
  return violations;
}

// `canonicalType` strips `required` so a type-fidelity comparison ignores it, which leaves this the
// only gate on the flag. It reads the sbType because that is where `SBBaseType` declares it.
function compareRequired(
  arg: string,
  baseEntry: StrictInputType,
  candidateEntry: StrictInputType,
  options: CompareArgTypesOptions
): Violation[] {
  if (
    options.strictTable !== true ||
    baseEntry.type?.required !== true ||
    candidateEntry.type?.required === true
  ) {
    return [];
  }
  return [
    {
      arg,
      kind: 'lost-required',
      message: 'the baseline records the arg as required but the candidate does not',
    },
  ];
}

const recordedTypeSummary = (summary: unknown): string | undefined => {
  if (summary === undefined || summary === null) {
    return undefined;
  }
  const text = String(summary);
  return text.trim() === '' ? undefined : text;
};

// Quoted so a recorded default carrying a newline stays on one violation line.
const describeDefault = (entry: StrictInputType): string =>
  entry.defaultValue !== undefined
    ? `defaultValue: ${JSON.stringify(String(entry.defaultValue))}`
    : `table summary: ${JSON.stringify(String(entry.table?.defaultValue?.summary))}`;

const printType = (type: SBType): string => JSON.stringify(canonicalType(type));

function isExactCallableClassification(
  baseline: SBType | undefined,
  candidate: SBType | undefined
): boolean {
  return (
    baseline?.name === 'other' &&
    typeof baseline.value === 'string' &&
    baseline.value.trim() !== '' &&
    candidate?.name === 'function' &&
    candidate.raw === baseline.value
  );
}

// Deep equality after normalization, or an enumerated improvement. Everything lateral fails and is
// accepted only through a reviewed baseline update. Both sides are already normalized recorded
// types, so the discriminants can be trusted.
function typeCurrentOrBetter(
  baseline: SBType,
  candidate: SBType,
  legacyManifestRuntime = false
): boolean {
  if (deepEqual(canonicalType(baseline), canonicalType(candidate))) {
    return true;
  }
  if (isExactCallableClassification(baseline, candidate)) return true;
  if (baseline.name === 'other') {
    if (
      candidate.name === 'other' &&
      normalizeLiteral(baseline.value) === normalizeLiteral(candidate.value)
    ) {
      return true;
    }
    // Unequal other-text falls through to stub resolution so a nothing-recorded marker accepts
    // any candidate, including another `other`.
    if (!isQuotedToken(baseline.value)) {
      return resolvesStub(baseline.value, candidate, legacyManifestRuntime);
    }
  }
  // `boolean | null` becomes an enum so `null` is selectable; both booleans must survive.
  if (baseline.name === 'boolean' && candidate.name === 'enum') {
    const values = new Set(candidate.value.map(normalizeLiteral));
    return values.has('true') && values.has('false');
  }
  const baselineMembers = memberSet(baseline);
  const candidateMembers = memberSet(candidate);
  if (
    baselineMembers !== undefined &&
    candidateMembers !== undefined &&
    [...baselineMembers].every((member) => candidateMembers.has(member))
  ) {
    return true;
  }
  if (
    baseline.name === candidate.name &&
    (baseline.name === 'union' || baseline.name === 'intersection')
  ) {
    const candidateValues = (candidate as Extract<SBType, { name: typeof baseline.name }>).value;
    return baseline.value.every((member) =>
      candidateValues.some((candidateMember) =>
        typeCurrentOrBetter(member, candidateMember, legacyManifestRuntime)
      )
    );
  }
  if (baseline.name === 'tuple' && candidate.name === 'tuple') {
    // Tuples are positional: each recorded slot must survive at its index; appended slots pass.
    return (
      candidate.value.length >= baseline.value.length &&
      baseline.value.every((member, index) =>
        typeCurrentOrBetter(member, candidate.value[index], legacyManifestRuntime)
      )
    );
  }
  if (baseline.name === 'object' && candidate.name === 'object') {
    // An empty baseline value means "not extracted", so any candidate object improves on it.
    return Object.entries(baseline.value).every(
      ([key, member]) =>
        candidate.value[key] !== undefined &&
        typeCurrentOrBetter(member, candidate.value[key], legacyManifestRuntime)
    );
  }
  if (baseline.name === 'array' && candidate.name === 'array') {
    return typeCurrentOrBetter(baseline.value, candidate.value, legacyManifestRuntime);
  }
  return false;
}

const SB_TYPE_NAMES: ReadonlySet<SBType['name']> = new Set<SBType['name']>([
  'array',
  'boolean',
  'date',
  'enum',
  'function',
  'intersection',
  'literal',
  'node',
  'number',
  'object',
  'other',
  'string',
  'symbol',
  'tuple',
  'union',
]);

// The canonical "engine extracted nothing" node; `resolvesStub` accepts any candidate for it.
const UNRESOLVED_TYPE: SBType = { name: 'other', value: 'undefined' };

// Recorded corpora and the legacy Web Components extractor emit malformed top-level sbTypes.
function normalizeRecordedType(type: SBType): SBType {
  const name = (type as { name?: unknown }).name;
  if (typeof name !== 'string') {
    return UNRESOLVED_TYPE;
  }
  if (!SB_TYPE_NAMES.has(name as SBType['name'])) {
    return { name: 'other', value: name };
  }
  const value = (type as { value?: unknown }).value;
  if (name === 'other') {
    return typeof value === 'string' ? type : UNRESOLVED_TYPE;
  }
  if (
    ((name === 'enum' || name === 'union' || name === 'intersection' || name === 'tuple') &&
      !Array.isArray(value)) ||
    ((name === 'array' || name === 'object') && (typeof value !== 'object' || value === null))
  ) {
    return UNRESOLVED_TYPE;
  }
  return type;
}

// The corpus markers for "the engine extracted nothing"; any candidate improves on them.
const UNRESOLVED_STUBS = new Set(['', 'undefined', 'empty-enum']);

// Legacy engines park what they cannot resolve in `other`, so its value is free text naming a real
// type rather than a shape. The legacy Web Components runtime also wrote free type text: under
// `legacyManifestRuntime`, `void` remains unresolved, nullable scalar unions resolve to the scalar,
// object-like text resolves to `object`, and function-looking text resolves to `function`.
// Anything else falls through to a reviewed re-record.
//
// Not the perf engine's `isOpaque`, which counts real type names an engine never looked through:
// `undefined` is an extraction-failure marker here and a resolved type name there.
const resolvesStub = (stub: string, candidate: SBType, legacyManifestRuntime = false): boolean => {
  const text = stub.trim();
  if (UNRESOLVED_STUBS.has(text)) {
    return true;
  }
  if (legacyManifestRuntime) {
    const legacyManifestRuntimeVerdict = resolvesLegacyManifestRuntimeStub(text, candidate);
    if (legacyManifestRuntimeVerdict !== undefined) {
      return legacyManifestRuntimeVerdict;
    }
  }
  if (candidate.name === 'literal') {
    return normalizeLiteral(candidate.value) === normalizeLiteral(text);
  }
  return isPopulatedStructure(candidate) || text === candidate.name;
};

function resolvesLegacyManifestRuntimeStub(text: string, candidate: SBType): boolean | undefined {
  if (text === 'void') {
    return true;
  }
  const nonNullableText = dropNullableLegacyUnionMembers(text);
  const typeTextVerdict = resolvesLegacyManifestRuntimeTypeText(nonNullableText, candidate);
  if (typeTextVerdict !== undefined) {
    return typeTextVerdict;
  }
  if (candidate.name === 'object' && isObjectLikeLegacyText(nonNullableText)) {
    return true;
  }
  if (
    LEGACY_MANIFEST_RUNTIME_SCALARS.has(candidate.name) &&
    nonNullableText.toLowerCase() === candidate.name
  ) {
    return true;
  }
  return candidate.name === 'function' &&
    (nonNullableText.includes('=>') || /\bFunction\b/.test(nonNullableText))
    ? true
    : undefined;
}

function resolvesLegacyManifestRuntimeTypeText(
  text: string,
  candidate: SBType
): boolean | undefined {
  const members = splitTopLevelUnion(text).filter(Boolean);
  const scalar = members.length === 1 ? legacyManifestRuntimeScalar(members[0]) : undefined;
  if (scalar !== undefined && STRICT_LEGACY_MANIFEST_RUNTIME_SCALARS.has(scalar)) {
    return candidate.name === scalar;
  }

  const literals = members.map(legacyManifestRuntimeLiteral);
  if (literals.length > 0 && literals.every((literal) => literal !== undefined)) {
    if (candidate.name !== 'enum') {
      return false;
    }
    const candidateValues = new Set(candidate.value.map(normalizeLiteral));
    return literals.every((literal) => candidateValues.has(normalizeLiteral(literal)));
  }

  if (
    literals.some((literal) => literal !== undefined) &&
    members.some((member) => legacyManifestRuntimeScalar(member) !== undefined)
  ) {
    return false;
  }

  return undefined;
}

function legacyManifestRuntimeScalar(text: string): SBType['name'] | undefined {
  const scalar = text.toLowerCase();
  return LEGACY_MANIFEST_RUNTIME_SCALARS.has(scalar as SBType['name'])
    ? (scalar as SBType['name'])
    : undefined;
}

function legacyManifestRuntimeLiteral(text: string): string | number | undefined {
  if (isQuotedToken(text)) {
    return normalizeLiteral(text);
  }
  return /^-?(?:\d+|\d*\.\d+)$/.test(text) ? Number(text) : undefined;
}

const dropNullableLegacyUnionMembers = (text: string): string =>
  splitTopLevelUnion(text)
    .filter((member) => member !== 'undefined' && member !== 'null')
    .join(' | ');

const isObjectLikeLegacyText = (text: string): boolean =>
  text.includes('<') || text.startsWith('{') || text.startsWith('[');

const splitTopLevelUnion = (text: string): string[] => {
  const members: string[] = [];
  let start = 0;
  let angleDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let parenDepth = 0;
  let quote: string | undefined;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const previous = text[index - 1];
    if (quote !== undefined) {
      if (char === quote && previous !== '\\') {
        quote = undefined;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '<') {
      angleDepth += 1;
    } else if (char === '>') {
      angleDepth = Math.max(0, angleDepth - 1);
    } else if (char === '{') {
      braceDepth += 1;
    } else if (char === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (char === '[') {
      bracketDepth += 1;
    } else if (char === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (char === '(') {
      parenDepth += 1;
    } else if (char === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (
      char === '|' &&
      angleDepth === 0 &&
      braceDepth === 0 &&
      bracketDepth === 0 &&
      parenDepth === 0
    ) {
      members.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }

  members.push(text.slice(start).trim());
  return members;
};

const isPopulatedStructure = (candidate: SBType): boolean => {
  switch (candidate.name) {
    case 'enum':
    case 'union':
    case 'intersection':
    case 'tuple':
      return candidate.value.length > 0;
    case 'object':
      return Object.keys(candidate.value).length > 0;
    case 'array':
      // An array always carries an element type, so it is never an empty shell.
      return true;
    default:
      return false;
  }
};

// Ignores `required` and `raw` at every level and normalizes literal-ish values.
function canonicalType(type: SBType): unknown {
  switch (type.name) {
    case 'enum':
      return { name: 'enum', value: type.value.map(normalizeLiteral) };
    case 'union':
    case 'intersection':
    case 'tuple':
      return { name: type.name, value: type.value.map(canonicalType) };
    case 'object':
      return {
        name: 'object',
        value: Object.fromEntries(
          Object.entries(type.value).map(([key, member]) => [key, canonicalType(member)])
        ),
      };
    case 'array':
      return { name: 'array', value: canonicalType(type.value) };
    case 'literal':
      return { name: 'literal', value: normalizeLiteral(type.value) };
    case 'other':
      return { name: 'other', value: normalizeLiteral(type.value) };
    case 'node':
      return { name: 'node', renderer: type.renderer };
    default:
      return { name: type.name };
  }
}

// The corpus records the same member as '"small"', 'small', or a literal member value, so quotes are
// stripped before comparing.
const normalizeLiteral = (value: unknown): string => {
  if (typeof value === 'string') {
    const match = /^"([^"]*)"$/.exec(value) ?? /^'([^']*)'$/.exec(value);
    if (match) {
      return match[1];
    }
    return value;
  }
  return String(value);
};

function memberSet(type: SBType): Set<string> | undefined {
  if (type.name === 'enum') {
    return new Set(type.value.map(normalizeLiteral));
  }
  if (type.name === 'literal') {
    return new Set([normalizeLiteral(type.value)]);
  }
  if (type.name === 'other' && typeof type.value === 'string' && isQuotedToken(type.value)) {
    return new Set([normalizeLiteral(type.value)]);
  }
  if (type.name === 'union' || type.name === 'intersection') {
    const members = type.value.map(literalishMember);
    if (members.every((member) => member !== undefined)) {
      return new Set(members as string[]);
    }
  }
  return undefined;
}

const literalishMember = (member: SBType): string | undefined => {
  if (member.name === 'literal') {
    return normalizeLiteral(member.value);
  }
  if (member.name === 'other' && typeof member.value === 'string' && isSingleToken(member.value)) {
    return normalizeLiteral(member.value);
  }
  return undefined;
};

const isSingleToken = (value: string): boolean =>
  /^"[^"]*"$/.test(value) || /^'[^']*'$/.test(value) || /^\S+$/.test(value);

const isQuotedToken = (value: unknown): boolean =>
  typeof value === 'string' && (/^"[^"]*"$/.test(value) || /^'[^']*'$/.test(value));

const findSameNamedCandidate = (
  arg: string,
  baseEntry: StrictInputType,
  candidate: StrictArgTypes
): StrictInputType | undefined => {
  const baseName = argName(arg, baseEntry);
  const baseCategory = baseEntry.table?.category;
  return Object.entries(candidate).find(
    ([candidateArg, candidateEntry]) =>
      argName(candidateArg, candidateEntry) === baseName &&
      (baseCategory === undefined || candidateEntry.table?.category === baseCategory)
  )?.[1];
};

const argName = (arg: string, entry: StrictInputType): string =>
  typeof entry.name === 'string' ? entry.name : arg;
