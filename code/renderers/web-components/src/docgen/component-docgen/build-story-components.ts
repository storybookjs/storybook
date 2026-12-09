import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { extractComponentDescription } from 'storybook/internal/csf-tools';
import type { DocgenPayload, DocgenProviderInput, StoryComponent } from 'storybook/internal/types';

import { resolve } from 'pathe';

import { mapArgTypes } from './arg-types/map-arg-types.ts';
import type { BuildDocgenContext } from './build-docgen.ts';
import type { TagResolver } from './tag-resolver.ts';
import type { CemManager } from './manifest/cem-manager.ts';
import type { ManifestDeclaration } from './manifest/types.ts';
import { parseStoryFile, resolveStoryComponent } from './resolve-component/resolve-component.ts';

// Wider than the names HTML allows for a custom element: the resolver decides which are elements.
const TAG_WITH_HYPHEN = /<([a-z][.\w\u00b7\u00c0-\u{EFFFF}]*-[-.\w\u00b7\u00c0-\u{EFFFF}]*)/giu;

// The tags a story file names: the element of its meta, and every tag with a hyphen in its code,
// whether in a template, in a string such as the content of a slot, or in a comment.
function namedTags(code: string, metaTag: string | undefined): string[] {
  const written = Array.from(code.matchAll(TAG_WITH_HYPHEN), ([, tag]) => tag.toLowerCase());
  return [...new Set([...(metaTag ? [metaTag] : []), ...written])].sort();
}

// By declaration, which a manifest keeps while it is unchanged: every story file names them all.
const mapped = new WeakMap<ManifestDeclaration, StoryComponent>();
const toStoryComponent = (declaration: ManifestDeclaration): StoryComponent => {
  let component = mapped.get(declaration);
  if (!component) {
    component = {
      description: extractComponentDescription(undefined, declaration.description).description,
      argTypes: mapArgTypes(declaration),
    };
    mapped.set(declaration, component);
  }
  return component;
};

export interface BuildStoryComponentsContext extends BuildDocgenContext {
  // For the tags a story file names besides the one of its meta, which `resolver` resolves.
  namedTagResolver: TagResolver;
  // The elements of the project's manifests, where it has any.
  manifest?: Pick<CemManager, 'refresh'>;
}

// The answer to an input that asks for `storyComponents`: every custom element the story file names
// that has a declaration, and every element of the manifests, under its tag name. A custom element
// is defined for the whole page, so a story's code can write any of them. `undefined` when the file
// cannot be read or parsed.
export async function buildStoryComponentsPayload(
  input: DocgenProviderInput,
  context: BuildStoryComponentsContext
): Promise<DocgenPayload | undefined> {
  const storyImportPath = getStoryImportPathFromEntry(input.entry);
  if (!storyImportPath) {
    return undefined;
  }
  const storyFilePath = resolve(process.cwd(), storyImportPath);
  const csf = parseStoryFile(storyFilePath, input.entry.title);
  if (!csf) {
    return undefined;
  }

  const meta = resolveStoryComponent(csf);
  const metaTag = 'tag' in meta ? meta.tag : undefined;
  const storyComponents: Record<string, StoryComponent> = {};
  for (const tag of namedTags(csf._code, metaTag)) {
    const resolver = tag === metaTag ? context.resolver : context.namedTagResolver;
    const found = await resolver.find(tag, { storyFilePath });
    if ('declaration' in found) {
      storyComponents[tag] = toStoryComponent(found.declaration);
    }
  }
  for (const [tag, { declaration }] of (await context.manifest?.refresh())?.tags ?? []) {
    storyComponents[tag] ??= toStoryComponent(declaration);
  }

  return {
    id: getComponentIdFromEntry(input.entry),
    name: metaTag ?? input.entry.title.slice(input.entry.title.lastIndexOf('/') + 1),
    path: storyImportPath,
    jsDocTags: {},
    storyComponents,
  };
}
