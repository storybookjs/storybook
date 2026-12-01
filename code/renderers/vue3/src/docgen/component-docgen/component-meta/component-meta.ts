/**
 * Shared `vue-component-meta` extraction used by both Vue docgen paths.
 *
 * The legacy path is the Vite plugin in `@storybook/vue3-vite`, which injects the
 * extracted meta into the preview bundle as `__docgenInfo`. The server path is the docgen provider in
 * `../../docgen-worker.ts`, which keeps the meta on the server and ships converted argTypes over the
 * `core/docgen` open service. Both must see identical meta, so all checker setup and normalization
 * lives here rather than in either caller.
 */
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, join, parse, resolve } from 'node:path';

import { getProjectRoot } from 'storybook/internal/common';
import {
  extractComponentJsDocInfo,
  resolveExportedSymbol,
  type ComponentJsDocInfo,
} from 'storybook/internal/component-meta';

import { relative } from 'pathe';
import type ts from 'typescript';
import {
  TypeMeta,
  createChecker,
  createCheckerByJson,
  type ComponentMeta,
  type ComponentMetaChecker,
  type EventMeta,
  type MetaCheckerOptions,
  type PropertyMetaSchema,
  type SlotMeta,
} from 'vue-component-meta';
import { parseMulti, type ComponentDoc, type DocGenOptions } from 'vue-docgen-api';

// Mirrors the JSON round-trip in toSerializableMeta: methods (e.g. `getDeclarations`) do not
// survive it, so their keys are dropped rather than kept as unconstructible phantom fields.
type AnyFunction = (...args: never[]) => unknown;

type Serializable<T> = T extends AnyFunction
  ? never
  : T extends readonly (infer E)[]
    ? Serializable<E>[]
    : T extends object
      ? { [K in keyof T as T[K] extends AnyFunction ? never : K]: Serializable<T[K]> }
      : T;

type MetaSourceEntry = {
  name: string;
  meta: ComponentMeta;
  jsDocInfo: ComponentJsDocInfo | undefined;
};

/** One component's normalized `vue-component-meta` output, tagged with the export it came from. */
export type MetaSource = {
  exportName: string;
  displayName: string;
  /** Component-level TypeScript type parameters declared by the SFC. */
  typeParams?: string;
  sourceFiles: string;
  jsDocTags?: Record<string, string[]>;
} & Serializable<ComponentMeta> &
  MetaCheckerOptions['schema'];

function toSerializableMeta<T>(obj: T): Serializable<T> {
  return JSON.parse(JSON.stringify(obj)) as Serializable<T>;
}

/** Checker options shared by every path so legacy and server extraction produce identical meta. */
export const CHECKER_OPTIONS: MetaCheckerOptions = {
  forceUseTs: true,
  noDeclarations: true,
  printer: { newLine: 1 },
  schema: true,
};

/**
 * Creates the `vue-component-meta` checker to use for extracting component meta/docs. Considers the
 * given tsconfig file (will use a fallback checker if it does not exist or is not supported).
 */
export async function createVueComponentMetaChecker(
  tsconfigPath = 'tsconfig.json'
): Promise<ComponentMetaChecker> {
  const projectRoot = getProjectRoot();

  const projectTsConfigPath = join(projectRoot, tsconfigPath);

  const defaultChecker = createCheckerByJson(projectRoot, { include: ['**/*'] }, CHECKER_OPTIONS);

  // prefer the tsconfig.json file of the project to support alias resolution etc.
  if (await fileExists(projectTsConfigPath)) {
    // vue-component-meta does currently not resolve tsconfig references (see https://github.com/vuejs/language-tools/issues/3896)
    // so we will return the defaultChecker if references are used.
    // Otherwise vue-component-meta might not work at all for the Storybook docgen.
    const references = await getTsConfigReferences(projectTsConfigPath);

    if (references.length > 0) {
      return defaultChecker;
    }
    return createChecker(projectTsConfigPath, CHECKER_OPTIONS);
  }

  return defaultChecker;
}

/**
 * Extracts and normalizes the meta of every documentable export in one file.
 *
 * Exports whose meta is empty or of an unknown type are dropped, so a file with one non-component
 * export cannot suppress the docgen of its siblings.
 */
export async function collectComponentMetaSources(
  checker: ComponentMetaChecker,
  id: string,
  typescript?: typeof ts
): Promise<MetaSource[]> {
  let entries: MetaSourceEntry[] = [];

  for (const name of checker.getExportNames(id)) {
    let meta: ComponentMeta | undefined;
    try {
      meta = checker.getComponentMeta(id, name);
    } catch {}

    if (!meta) {
      continue;
    }

    entries.push({
      name,
      meta,
      jsDocInfo: typescript
        ? extractVueComponentJsDocInfo(typescript, checker, id, name)
        : undefined,
    });
  }

  if (entries.length === 0) {
    return [];
  }

  const typeParams = await extractVueSfcTypeParams(id);
  const fixedComponentsMeta = await applyVueDocgenApiTempFixes(
    id,
    entries.map((entry) => entry.meta),
    entries.map((entry) => entry.name),
    getVueDocgenApiOptions(checker)
  );
  entries = entries.map((entry, index) => ({ ...entry, meta: fixedComponentsMeta[index]! }));

  const metaSources: MetaSource[] = [];

  entries.forEach(({ name, meta, jsDocInfo }) => {
    // filter out empty meta
    const isEmpty =
      !meta.props.length && !meta.events.length && !meta.slots.length && !meta.exposed.length;

    if (isEmpty || meta.type === TypeMeta.Unknown) {
      return;
    }

    // we remove nested object schemas here since they are not used inside Storybook (we don't generate controls for object properties)
    // and they can cause "out of memory" issues for large/complex schemas (e.g. HTMLElement)
    // it also reduced the bundle size when running "storybook build" when such schemas are used
    (['props', 'events', 'slots', 'exposed'] as const).forEach((key) => {
      meta[key].forEach((value) => {
        if (Array.isArray(value.schema)) {
          value.schema.forEach((eventSchema) => removeNestedSchemas(eventSchema));
        } else {
          removeNestedSchemas(value.schema);
        }
      });
    });

    const exposed = meta.exposed
      // Drop `onX` handler entries duplicating a declared event. Only the prefixed form is a
      // duplicate: an exposed member merely named like an event (`focus` beside a `focus` event)
      // is an authored `defineExpose` member and has to stay.
      .filter((expose) => {
        if (!/^on[A-Z]/.test(expose.name)) {
          return true;
        }

        const eventName = lowercaseFirstLetter(expose.name.slice('on'.length));
        return !meta.events.some((event) => event.name === eventName);
      })
      // remove duplicated "$slots" expose
      .filter((expose) => {
        if (expose.name === '$slots') {
          const slotNames = meta.slots.map((slot) => slot.name);
          return !slotNames.every((slotName) => expose.type.includes(slotName));
        }
        return true;
      });

    metaSources.push(
      toSerializableMeta({
        exportName: name,
        displayName: name === 'default' ? getFilenameWithoutExtension(id) : name,
        typeParams,
        ...meta,
        props: meta.props.filter(isDocumented),
        events: meta.events.filter(isDocumented),
        slots: meta.slots.filter(isDocumented),
        description: jsDocInfo?.description,
        jsDocTags: jsDocInfo?.jsDocTags,
        exposed: exposed.filter(isDocumented),
        sourceFiles: relative(process.cwd(), id),
      })
    );
  });

  return metaSources;
}

/** Members tagged `@ignore` stay out of every docs surface, as they did with builder docgen. */
const isDocumented = (member: { tags?: { name: string }[] }) =>
  !member.tags?.some((tag) => tag.name === 'ignore');

async function extractVueSfcTypeParams(id: string): Promise<string | undefined> {
  if (!id.endsWith('.vue')) {
    return undefined;
  }

  try {
    const source = await readFile(id, 'utf-8');
    // Scan open tags one by one: only the `<script setup>` block may declare `generic`, and the
    // attribute value may be unquoted.
    for (const [openTag] of source.matchAll(/<script\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
      if (!/\bsetup\b/.test(openTag)) {
        continue;
      }
      const generic = openTag.match(/\bgeneric\s*=\s*(?:(["'])(.*?)\1|([^\s'">]+))/);
      return generic?.[2] ?? generic?.[3];
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractVueComponentJsDocInfo(
  typescript: typeof ts,
  checker: ComponentMetaChecker,
  id: string,
  exportName: string
): ComponentJsDocInfo | undefined {
  const program = checker.getProgram();
  const sourceFile = program?.getSourceFile(id.replace(/\\/g, '/'));
  if (!program || !sourceFile) {
    return undefined;
  }

  const typeChecker = program.getTypeChecker();
  const symbol = resolveExportedSymbol(typescript, typeChecker, sourceFile, exportName);
  if (!symbol) {
    return undefined;
  }

  return extractComponentJsDocInfo(typescript, typeChecker, symbol);
}

/** Gets the filename without file extension. */
function getFilenameWithoutExtension(filename: string) {
  return parse(filename).name;
}

/** Lowercases the first letter. */
function lowercaseFirstLetter(string: string) {
  return string.charAt(0).toLowerCase() + string.slice(1);
}

/** Checks whether the given file path exists. */
async function fileExists(fullPath: string) {
  try {
    await stat(fullPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds the `vue-docgen-api` options from the checker's tsconfig. The fallback it feeds is
 * best-effort, so a checker without a program yields no options rather than failing the docgen.
 */
function getVueDocgenApiOptions(checker: ComponentMetaChecker): DocGenOptions | undefined {
  try {
    const alias = getVueDocgenApiAliases(checker.getProgram()?.getCompilerOptions());
    return alias ? { alias } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Translates the checker's tsconfig `paths` into the `alias` option of `vue-docgen-api`.
 *
 * `vue-docgen-api` follows imported types (`defineProps<Props>()`, `defineEmits<Emits>()`) on its
 * own, so without the aliases the checker already resolves, every aliased type import is reported
 * as missing and the descriptions behind it are lost. Only `prefix/*` mappings are translated, as
 * `vue-docgen-api` matches aliases by `<alias>/` prefix. The first target wins: with several targets
 * `vue-docgen-api` checks each one for an exact file on disk, which an import without an extension
 * never matches.
 */
export function getVueDocgenApiAliases(
  compilerOptions: ts.CompilerOptions | undefined
): Record<string, string> | undefined {
  const paths = compilerOptions?.paths;
  // TypeScript resolves `paths` against `baseUrl`, or against the declaring tsconfig's directory
  // (the internal `pathsBasePath`) when no `baseUrl` is set.
  const basePath =
    compilerOptions?.baseUrl ?? (compilerOptions?.pathsBasePath as string | undefined);

  if (!paths || !basePath) {
    return undefined;
  }

  const aliases: Record<string, string> = {};

  for (const [pattern, targets] of Object.entries(paths)) {
    const target = targets[0];
    if (!pattern.endsWith('/*') || !target?.endsWith('/*')) {
      continue;
    }

    const aliasKey = pattern.slice(0, -'/*'.length);
    const targetDir = target.slice(0, -'/*'.length);
    if (!aliasKey || aliasKey.includes('*') || targetDir.includes('*')) {
      continue;
    }

    aliases[aliasKey] = isAbsolute(targetDir) ? targetDir : resolve(basePath, targetDir);
  }

  return Object.keys(aliases).length > 0 ? aliases : undefined;
}

/**
 * Fills the gaps Volar cannot extract yet from a `vue-docgen-api` parse of the same file:
 *
 * - Event descriptions: https://github.com/vuejs/language-tools/issues/3893
 * - Runtime-declared emits that Volar drops or leaks as handler props
 * - Template-declared slots: Volar only infers slots for `<script setup>` components, so an
 *   Options API component loses every template slot, and `@slot` comment descriptions are never
 *   read for anyone
 *
 * Performance note: `parseMulti` takes a few milliseconds (8-20ms) and only runs when a gap is
 * actually present in the extracted meta. Delete each merge once Volar covers it, and uninstall
 * the vue-docgen-api dependency when both are gone.
 */
export async function applyVueDocgenApiTempFixes(
  filename: string,
  componentsMeta: ComponentMeta[],
  exportNames: string[],
  docgenOptions?: DocGenOptions
): Promise<ComponentMeta[]> {
  const source = await readVueDocgenApiFallbackSource(filename);
  const hasEvents = componentsMeta.some((meta) => meta.events.length > 0);
  const needsEventRestore = hasRuntimeEmitsDeclaration(source);
  const needsSlots = hasTemplateSlotGap(filename, componentsMeta, source);

  if (!hasEvents && !needsEventRestore && !needsSlots) {
    return componentsMeta;
  }

  try {
    const parsedComponentDocs = await parseMultiForFallback(filename, docgenOptions);

    // vue-docgen-api reorders its docs (default export first), so positional pairing would attach
    // another export's events to this meta in multi-export files.
    const parsedByExportName = new Map(parsedComponentDocs.map((doc) => [doc.exportName, doc]));

    componentsMeta.forEach((meta, index) => {
      const parsed = parsedByExportName.get(exportNames[index]!);
      if (!parsed) {
        return;
      }
      if (hasEvents || needsEventRestore) {
        mergeEventDescriptions(meta, parsed.events);
      }
      if (needsEventRestore) {
        restoreMissingRuntimeEvents(meta, parsed.events);
      }
      if (needsSlots) {
        mergeTemplateSlots(meta, parsed.slots, source);
      }
    });
  } catch {
    // noop
  }

  return componentsMeta;
}

/** `vue-docgen-api`'s default `validExtends` (skip `node_modules`), minus `.vue` files. */
const isParsableTypeSource = (fullFilePath: string) =>
  !/[\\/]node_modules[\\/]/.test(fullFilePath) && !fullFilePath.endsWith('.vue');

/**
 * `vue-docgen-api` parses every imported type source as plain TypeScript, so a type imported from
 * a `.vue` file (`import type { Props } from './Base.vue'`) makes `parseMulti` throw and the whole
 * fallback is lost for that file. On a throw, parse again with `.vue` files rejected by
 * `validExtends`, the check `vue-docgen-api` runs before it reads an imported type or `extends`
 * source. A `.vue` type source then contributes nothing instead of failing the file; a `.vue`
 * `extends` base in the same file is skipped too, which the throw already lost.
 */
async function parseMultiForFallback(
  filename: string,
  docgenOptions: DocGenOptions | undefined
): Promise<ComponentDoc[]> {
  try {
    return await parseMulti(filename, docgenOptions);
  } catch {
    return parseMulti(filename, { ...docgenOptions, validExtends: isParsableTypeSource });
  }
}

async function readVueDocgenApiFallbackSource(filename: string): Promise<string | undefined> {
  if (!/\.(?:vue|tsx?|jsx?)$/.test(filename)) {
    return undefined;
  }

  try {
    return await readFile(filename, 'utf-8');
  } catch {
    return undefined;
  }
}

function hasRuntimeEmitsDeclaration(source: string | undefined): boolean {
  if (!source) {
    return false;
  }

  return /defineEmits\s*\(\s*[\[{]/.test(source) || /\bemits\s*:/.test(source);
}

function mergeEventDescriptions(meta: ComponentMeta, events: ComponentDoc['events']): void {
  if (!meta.events.length || !events?.length) {
    return;
  }

  for (const event of meta.events) {
    const parsed = events.find((i) => i.name === event.name);
    if (parsed?.description) {
      (event as typeof event & { description: string }).description = parsed.description;
    }
    // Volar drops event JSDoc tags along with the description, which hides `@ignore`.
    if (!event.tags.length && parsed?.tags?.length) {
      event.tags = parsed.tags.map((tag) => ({
        name: tag.title,
        text: 'content' in tag && typeof tag.content === 'string' ? tag.content : undefined,
      }));
    }
  }
}

function restoreMissingRuntimeEvents(meta: ComponentMeta, events: ComponentDoc['events']): void {
  for (const event of events ?? []) {
    if (meta.events.some((candidate) => candidate.name === event.name)) {
      continue;
    }

    meta.events.push({
      name: event.name,
      description: event.description ?? '',
      tags: [],
      type: 'any[]',
      signature: `(event: "${event.name}", ...args: any[]): void`,
      schema: ['any'],
      declarations: [],
    } as unknown as EventMeta);
    removeLeakedEventHandlerProp(meta, event.name);
  }
}

/**
 * A declared emit and its `onX` handler prop are one contract in Vue, so once the event is
 * restored the handler prop is a duplicate — whether Volar synthesized it or the author spelled
 * it out.
 */
function removeLeakedEventHandlerProp(meta: ComponentMeta, eventName: string): void {
  const propName = `on${eventName.charAt(0).toUpperCase()}${eventName.slice(1)}`;

  for (let index = meta.props.length - 1; index >= 0; index -= 1) {
    if (meta.props[index]?.name === propName) {
      meta.props.splice(index, 1);
    }
  }
}

/**
 * Whether the SFC template declares slots that the extracted meta misses, entirely or by
 * description. Reading the source keeps `parseMulti` away from the common slot-less component.
 *
 * The vue-docgen-api fallback cannot parse script blocks, so this template-text repair is
 * .vue-only. TSX/JSX components are covered by the type-driven extraction itself:
 * vue-component-meta reads the explicit `slots: Object as SlotsType<...>` option on
 * `defineComponent` (Vue 3.3+), including JSDoc descriptions on its members — the same channel
 * the checker uses for props. Runtime slot consumption (`useSlots()`, context slots) is
 * invisible to every static extractor, so untyped TSX slots correctly stay out of the docgen;
 * typing the slots is the only way to declare them there.
 */
function hasTemplateSlotGap(
  filename: string,
  componentsMeta: ComponentMeta[],
  source: string | undefined
): boolean {
  if (!filename.endsWith('.vue')) {
    return false;
  }

  const hasGap = componentsMeta.some(
    (meta) => meta.slots.length === 0 || meta.slots.some((slot) => !slot.description)
  );
  if (!hasGap) {
    return false;
  }

  return /<slot[\s/>]/.test(source ?? '');
}

/**
 * A dynamic `:name` directive is reported by vue-docgen-api as a slot named after the raw
 * expression, alongside a pseudo-binding literally named "name". That pseudo-binding alone is
 * not a reliable marker, though: a static slot's `v-bind="{ name: ..., ... }"` spread produces
 * the identical "name" pseudo-binding while `slot.name` stays the real static attribute. Reading
 * the source text disambiguates the two — only a genuine `:name`/`v-bind:name` directive whose
 * value matches the reported name is actually dynamic.
 */
const NAME_DIRECTIVE = /(?:^|\s)(?::|v-bind:)name\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

type TemplateSlotDoc = NonNullable<ComponentDoc['slots']>[number];

function isDynamicSlotName(slot: TemplateSlotDoc, source: string | undefined): boolean {
  const hasNameBinding = slot.bindings?.some((binding) => binding.name === 'name') ?? false;
  if (!hasNameBinding || !source) {
    return false;
  }

  const expression = slot.name.trim();
  for (const match of source.matchAll(NAME_DIRECTIVE)) {
    if ((match[1] ?? match[2] ?? '').trim() === expression) {
      return true;
    }
  }
  return false;
}

/**
 * The conventional `expr ?? 'literal'` shape folds to its fallback literal — the slot name the
 * author expects — and every other dynamic name is dropped: merged raw, it would ship an
 * argType key no story arg can address, and a wrong key is worse than no key.
 */
const FOLDABLE_SLOT_NAME = /^\s*[\w$][\w$.]*\s*\?\?\s*(?:'([^']+)'|"([^"]+)")\s*$/;

function resolveTemplateSlotName(slot: TemplateSlotDoc, isDynamic: boolean): string | undefined {
  if (!isDynamic) {
    return slot.name;
  }

  const fallback = slot.name.match(FOLDABLE_SLOT_NAME);
  return fallback?.[1] || fallback?.[2];
}

/** Merges template-derived slots into the meta: descriptions onto known slots, missing slots whole. */
function mergeTemplateSlots(
  meta: ComponentMeta,
  slots: ComponentDoc['slots'],
  source: string | undefined
): void {
  for (const slot of slots ?? []) {
    const isDynamic = isDynamicSlotName(slot, source);
    const slotName = resolveTemplateSlotName(slot, isDynamic);
    if (!slotName) {
      continue;
    }

    const existing = meta.slots.find((candidate) => candidate.name === slotName);
    if (existing) {
      if (!existing.description && slot.description) {
        existing.description = slot.description;
      }
      continue;
    }

    // The "name" pseudo-binding marks a dynamic `:name` attribute, not a scoped slot prop —
    // strip it only when the directive is genuinely dynamic; a static slot's `v-bind` spread
    // may legitimately expose a scoped-slot prop also named "name".
    const bindings = (slot.bindings ?? [])
      .filter((binding) => binding.name && (!isDynamic || binding.name !== 'name'))
      .map((binding) => `${binding.name}: ${binding.type?.name ?? 'unknown'}`);
    const type = bindings.length > 0 ? `{ ${bindings.join('; ')} }` : '{}';
    meta.slots.push({
      name: slotName,
      description: slot.description ?? '',
      type,
      schema: type,
      tags: [],
    } as unknown as SlotMeta);
  }
}

/**
 * Gets a list of tsconfig references for the given tsconfig This is only needed for the temporary
 * workaround/fix for: https://github.com/vuejs/language-tools/issues/3896
 */
async function getTsConfigReferences(tsConfigPath: string) {
  try {
    const content = JSON.parse(await readFile(tsConfigPath, 'utf-8'));

    if (!('references' in content) || !Array.isArray(content.references)) {
      return [];
    }
    return content.references as unknown[];
  } catch {
    // invalid project tsconfig
    return [];
  }
}

/**
 * Removes any nested schemas from the given main schema (e.g. from a prop, event, slot or exposed).
 * Useful to drastically reduce build size and prevent out of memory issues when large schemas (e.g.
 * HTMLElement, MouseEvent) are used.
 */
function removeNestedSchemas(schema: PropertyMetaSchema) {
  if (typeof schema !== 'object') {
    return;
  }
  if (schema.kind === 'enum') {
    // for enum types, we do not want to remove the schemas because otherwise the controls will be missing
    // instead we remove the nested schemas for the enum entries to prevent out of memory errors for types like "HTMLElement | MouseEvent"
    schema.schema?.forEach((enumSchema) => removeNestedSchemas(enumSchema));
    return;
  }
  if (schema.kind === 'literal') {
    // a TS enum member: a qualified name plus the runtime value it stands for, nothing nested
    return;
  }
  delete schema.schema;
}
