/**
 * The docs toolset's one environment-specific dependency.
 *
 * Everything that differs between runtimes — live open services, the manifests core builds itself,
 * or manifest files fetched from a hosted Storybook — is hidden behind this seam, so the toolset
 * definition stays a pure mapping from ids to formatted output.
 */

import type {
  AllManifests,
  ComponentManifest,
  ComponentManifestV1,
  Doc,
  DocV1,
} from './manifest-formatter/manifest-types.ts';

/**
 * One fully-assembled entry: docgen, stories, and MDX content already merged. This is the shape the
 * Markdown formatters consume, which is why it uses the inline manifest types rather than the
 * shallow index rows `list` returns.
 */
export type ResolvedDocsEntry =
  | { kind: 'component'; component: ComponentManifest }
  | { kind: 'doc'; doc: Doc };

export type DocsAccess = {
  /** Shallow component + standalone-docs index. Story ids are resolved only when requested. */
  list(options: { withStoryIds: boolean }): Promise<AllManifests>;
  /** One component or standalone docs entry, fully assembled; undefined when the id is unknown. */
  resolve(id: string): Promise<ResolvedDocsEntry | undefined>;
  /** One component with only its stories, for an access whose `resolve` runs docgen for them. */
  resolveStories?(id: string): Promise<ResolvedDocsEntry | undefined>;
  /** The id and name of every listed entry, for an access that reads them more cheaply than `list`. */
  listNames?(): Promise<EntryName[]>;
};

export type EntryName = { id: string; name: string };

export async function listEntryNames(access: DocsAccess): Promise<EntryName[]> {
  if (access.listNames) {
    return access.listNames();
  }
  const manifests = await access.list({ withStoryIds: false });
  return [
    ...Object.values(manifests.componentManifest.components).map(({ id, name }) => ({ id, name })),
    ...Object.values(manifests.docsManifest?.docs ?? {}).map(({ id, name, title }) => ({
      id,
      name: title ?? name,
    })),
  ];
}

/** A component with its name, import and stories, and none of its docgen or attached docs. */
export async function resolveStories(
  access: DocsAccess,
  id: string
): Promise<ResolvedDocsEntry | undefined> {
  if (access.resolveStories) {
    return access.resolveStories(id);
  }
  const entry = await access.resolve(id);
  if (entry?.kind !== 'component') {
    return undefined;
  }
  const { name, import: componentImport, stories } = entry.component;
  return { kind: 'component', component: { id, name, import: componentImport, stories } };
}

/** A listing with no components and no standalone docs. */
export function emptyManifests(): AllManifests {
  return { componentManifest: { v: 1, components: {} } };
}

/**
 * Assembles a shallow (v1) listing. The docs manifest is omitted entirely when there are no
 * standalone docs — the formatters read its absence as "print no Docs section".
 */
export function toShallowManifests(
  components: Record<string, ComponentManifestV1>,
  docs: Record<string, DocV1>
): AllManifests {
  return {
    componentManifest: { v: 1, components },
    ...(Object.keys(docs).length > 0 ? { docsManifest: { v: 1, docs } } : {}),
  };
}
