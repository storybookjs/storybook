import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import {
  type ExportReader,
  createComponentNodeResolver,
  createModuleResolver,
  defaultResolveConditionNames,
  extractDeclaredSubcomponents,
  extractSubcomponents,
  getStoryImportPathFromEntry,
  jsTsSourceExtensions,
  resolveFileOrUndefined,
  typescriptExtensionAlias,
} from 'storybook/internal/common';
import {
  type CsfFile,
  type ESTree as E,
  type ESTreeNode,
  SourceEditor,
  collectImportBindings,
  loadCsf,
  parseExpression,
  propertyValue,
  type ReferenceModule,
  walk as walkScript,
} from 'storybook/internal/csf-tools';
import type { IndexEntry } from 'storybook/internal/types';

import { walk as walkMarkup } from 'zimmerframe';

import { parseSvelteSource } from '../../../svelte-csf/indexer/parser.ts';
import { getDefineMetaFirstArgumentObjectExpression } from '../../../svelte-csf/parser/extract/svelte/define-meta.ts';
import { extractSvelteASTNodes } from '../../../svelte-csf/parser/extract/svelte/nodes.ts';
import type { SvelteAST } from '../../../svelte-csf/parser/ast.ts';

export interface ResolvedSvelteComponent {
  componentPath: string;
  exportName: string;
  name: string;
}

const moduleResolver = createModuleResolver({
  extensions: ['.svelte', ...jsTsSourceExtensions],
  // TypeScript projects import `./index.ts` as `./index.js`, as SvelteKit's packaging requires.
  extensionAlias: typescriptExtensionAlias,
  mainFields: ['svelte', 'module', 'main'],
  // Core's conditions plus `svelte`, so a `storybook` entry resolves as it does in the preview.
  conditionNames: ['svelte', ...defaultResolveConditionNames],
  tsconfig: 'auto',
});

// The editor of the JS a module exposes: a `.svelte` file's module script, or the file itself.
// `undefined` when it cannot be read or parsed.
function moduleEditor(filePath: string) {
  try {
    const file = readFileSync(filePath, 'utf8');
    if (!filePath.endsWith('.svelte')) return new SourceEditor(file, filePath);
    const { source, ast } = parseSvelteSource(file);
    const module = ast.module?.content as { start: number; end: number } | undefined;
    return module && new SourceEditor(source.slice(module.start, module.end), `${filePath}.ts`);
  } catch {
    return undefined;
  }
}

function readModule(filePath: string): ReferenceModule | undefined {
  const editor = moduleEditor(filePath);
  return editor && { editor, filePath };
}

// A component is the default export of a `.svelte` file; its module script exports the rest.
const isComponent = (filePath: string, exportName: string) =>
  filePath.endsWith('.svelte') && exportName === 'default';

const exportReader: ExportReader = {
  resolver: moduleResolver,
  readModule,
  ownsExport: isComponent,
};

// Core reads every module in the chain with this reader, so a `.svelte` file in it exposes its
// module script, and the declaration core follows an import to is a `.svelte` file's default.
const resolveComponentExpression = createComponentNodeResolver({ reader: exportReader });

const unresolved = (specifier: string, exportName: string) =>
  new Error(`Could not resolve \`${specifier}\` export \`${exportName}\``);

// A story file read for the components it names: a CSF file, or a Svelte CSF file's `defineMeta`
// object, its scripts, and the tags of its markup that name a member, such as `<UI.Button>`.
type StoryFile = { storyPath: string } & (
  | { csf: CsfFile }
  | {
      meta: E.ObjectExpression | undefined;
      module: ReferenceModule;
      instance: ReferenceModule | undefined;
      memberTags: string[];
    }
);

async function readStoryFile(entry: IndexEntry): Promise<StoryFile | undefined> {
  const importPath = getStoryImportPathFromEntry(entry);
  if (!importPath) return undefined;
  const storyPath = resolve(importPath);
  const file = await readFile(storyPath, 'utf8');
  return storyPath.endsWith('.svelte')
    ? { storyPath, ...(await readSvelteMeta(file, storyPath)) }
    : { storyPath, csf: loadCsf(file, { makeTitle: () => entry.title }).parse() };
}

const scriptWithMeta = (story: StoryFile): ReferenceModule =>
  'csf' in story ? { editor: story.csf.editor, filePath: story.storyPath } : story.module;

const metaComponent = (story: StoryFile): ESTreeNode | undefined =>
  'csf' in story ? story.csf._metaAnnotations.component : propertyValue(story.meta, 'component');

const metaSubcomponents = (story: StoryFile) =>
  'csf' in story
    ? extractDeclaredSubcomponents(story.csf)
    : extractSubcomponents(propertyValue(story.meta, 'subcomponents'), story.module.editor.program);

// The component a node in the meta names: `meta.component` when `node` is left out, else one entry
// of `meta.subcomponents`. Throws when the node names an import that does not lead to a component.
function resolveComponentNode(
  story: StoryFile,
  node?: ESTreeNode
): ResolvedSvelteComponent | undefined {
  const expression = node ?? metaComponent(story);
  if (!expression) return undefined;

  const resolved = resolveComponentExpression(scriptWithMeta(story), expression);
  if ('reason' in resolved) {
    switch (resolved.reason) {
      case 'unreadable-component-expression':
        throw new Error(`Cannot resolve the component \`${resolved.expression}\``);
      case 'missing-export':
        throw unresolved(resolved.importId, resolved.exportName);
      case 'no-meta-component':
      case 'no-component-import':
        return undefined;
      default: {
        const unhandled: never = resolved;
        throw new Error(`Unhandled resolution ${JSON.stringify(unhandled)}`);
      }
    }
  }
  const { importId, path, exportName, localName } = resolved.component;
  if (!importId) return undefined;
  if (!path || !isComponent(path, exportName)) throw unresolved(importId, exportName);
  return { componentPath: path, exportName, name: localName };
}

export async function resolveStoryComponent(
  entry: IndexEntry
): Promise<ResolvedSvelteComponent | undefined> {
  const story = await readStoryFile(entry);
  return story && resolveComponentNode(story);
}

// The meta component of a story file the caller has already parsed as CSF, as
// `resolveStoryComponent` resolves it.
export function resolveCsfComponent(
  storyPath: string,
  csf: CsfFile
): ResolvedSvelteComponent | undefined {
  return resolveComponentNode({ storyPath, csf });
}

// The components a meta lists in `subcomponents`, by the name it lists them under. They resolve
// like the meta's own component. One that does not resolve is left out, so it does not cost the
// main component its docs.
export async function resolveStorySubcomponents(
  entry: IndexEntry
): Promise<Record<string, ResolvedSvelteComponent>> {
  const story = await readStoryFile(entry);
  if (!story) return {};
  const resolved: Record<string, ResolvedSvelteComponent> = {};
  for (const { name, node } of metaSubcomponents(story)) {
    try {
      const component = resolveComponentNode(story, node);
      if (component) resolved[name] = { ...component, name };
    } catch {
      continue;
    }
  }
  return resolved;
}

// `UI.Button` as written, when a node is such a chain of names.
function memberName(node: ESTreeNode): string | undefined {
  if (node.type === 'Identifier') return node.name;
  if (node.type !== 'MemberExpression' || node.computed || node.property.type !== 'Identifier') {
    return undefined;
  }
  const object = memberName(node.object);
  return object && `${object}.${node.property.name}`;
}

// The names of a script that markup can write as the tag of a component: an import, or a member
// the script reads, such as `UI.Button`. By convention a component has a capital. Without that
// rule every `expect.any` is followed to the module that declares it.
function componentNames({ editor }: ReferenceModule): string[] {
  const names = [...collectImportBindings(editor.program).keys()];
  walkScript(editor.program, (node) => {
    const name = node.type === 'MemberExpression' && memberName(node);
    if (name) names.push(name);
  });
  return names.filter((name) => /^\p{Lu}/u.test(name.slice(name.lastIndexOf('.') + 1)));
}

const inNodeModules = (filePath: string) => /[\\/]node_modules[\\/]/.test(filePath);

function importsFromPackage({ editor, filePath }: ReferenceModule, name: string): boolean {
  const imported = collectImportBindings(editor.program).get(name);
  const file = imported && resolveFileOrUndefined(moduleResolver, filePath, imported.importId);
  return !!imported && (!file || inNodeModules(file));
}

// The components the markup of a story file can name, by the tag markup writes for them: the
// imports of the file that lead to a component. In a Svelte CSF file a name of the instance script
// hides one of the module script. A component of a package is only there when the meta names it.
// `undefined` when the file is no story file.
export async function resolveStoryComponents(
  entry: IndexEntry
): Promise<Record<string, ResolvedSvelteComponent> | undefined> {
  const story = await readStoryFile(entry);
  if (!story) return undefined;
  const scripts =
    'csf' in story
      ? [scriptWithMeta(story)]
      : [story.instance, story.module].filter((script) => script !== undefined);
  const namedByMeta = new Set(
    [metaComponent(story), ...metaSubcomponents(story).map(({ node }) => node)].flatMap(
      (node) => (node && memberName(node)) || []
    )
  );
  const names = new Set([
    ...scripts.flatMap(componentNames),
    ...('csf' in story ? [] : story.memberTags),
    ...namedByMeta,
  ]);

  const resolved: Record<string, ResolvedSvelteComponent> = {};
  for (const name of [...names].sort()) {
    const [root] = name.split('.');
    const script = scripts.find(({ editor }) => editor.scopes.program.bindings.has(root));
    if (!script) continue;
    const fromMeta = namedByMeta.has(name);
    // Following a name into a package parses the package, so it is left out before that.
    if (!fromMeta && importsFromPackage(script, root)) continue;
    try {
      const resolution = resolveComponentExpression(script, parseExpression(name));
      if ('reason' in resolution) continue;
      const { importId, path, exportName } = resolution.component;
      if (!importId || !path || !isComponent(path, exportName)) continue;
      if (fromMeta || !inNodeModules(path)) {
        resolved[name] = { componentPath: path, exportName, name };
      }
    } catch {
      continue;
    }
  }
  return resolved;
}

const scriptModule = (
  source: string,
  script: SvelteAST.Script,
  storyPath: string
): ReferenceModule => {
  const { start, end } = script.content as unknown as { start: number; end: number };
  return {
    editor: new SourceEditor(source.slice(start, end), `${storyPath}.ts`),
    filePath: storyPath,
  };
};

async function readSvelteMeta(file: string, storyPath: string) {
  const { source, ast } = parseSvelteSource(file);
  const nodes = await extractSvelteASTNodes({ ast, filename: storyPath });
  const { start, end } = getDefineMetaFirstArgumentObjectExpression({
    nodes,
    filename: storyPath,
  }) as unknown as { start: number; end: number };
  const meta = parseExpression(source.slice(start, end));
  const memberTags: string[] = [];
  walkMarkup<SvelteAST.SvelteNode, null>(ast.fragment, null, {
    Component(node, { next }) {
      if (node.name.includes('.')) memberTags.push(node.name);
      next();
    },
  });
  return {
    meta: meta.type === 'ObjectExpression' ? meta : undefined,
    module: scriptModule(source, ast.module!, storyPath),
    instance: ast.instance ? scriptModule(source, ast.instance, storyPath) : undefined,
    memberTags,
  };
}
