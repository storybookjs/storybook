/**
 * Docs access backed by the live open services (docgen-server mode, selected when the docgen
 * services actually registered — see `createLocalDocsAccess`).
 *
 * Two properties make this different from reading the service aggregates directly. Visibility comes
 * from `core/docgen`'s `manifestIndex`, which the server answers from the story index, so the
 * listing matches what core's manifest generator would emit — same `manifest` tag filter, same
 * component selection, same order — instead of whatever happens to have been extracted so far. And
 * single-entry lookups use the per-id queries, so resolving one component never triggers docgen
 * extraction for every component. The names a `docs show` miss suggests from come from the same
 * command.
 */

import {
  OpenServiceDocgenMissingComponentError,
  OpenServiceMissingServiceError,
} from '../../../../server-errors.ts';
import { readComponent } from '../../services/component-state-key.ts';
import type { DocgenService, ManifestIndex } from '../../services/docgen/definition.ts';
import type { StoryDocsService } from '../../services/story-docs/definition.ts';
import type { ToolsetGetService } from '../../toolset-definition.ts';
import { toShallowManifests, type DocsAccess, type ResolvedDocsEntry } from './access.ts';
import {
  adaptCoreComponent,
  adaptCoreDoc,
  type CoreDocgenComponent,
} from './manifest-formatter/adapt-core-manifest.ts';
import type { ComponentManifestV1, DocV1 } from './manifest-formatter/manifest-types.ts';
import { selectAttachedDocs, type MdxPayload } from './map.ts';

/** Stable addon-docs MDX service id. Kept local so the docs toolset does not import core-server. */
const MDX_SERVICE_ID = 'addon-docs/mdx';

type MdxService = {
  queries: {
    mdxForAllComponents: {
      loaded: () => Promise<Record<string, MdxPayload | undefined>>;
    };
    mdxForComponent: {
      loaded: (input: { id: string }) => Promise<MdxPayload | undefined>;
    };
  };
};

export type ServiceDocsAccessOptions = {
  getService: ToolsetGetService;
};

/** Optional services resolve to `undefined` rather than throwing when they are not registered. */
function tryGetService<T>(getService: ToolsetGetService, serviceId: string): T | undefined {
  try {
    return getService<T>(serviceId, { internal: true });
  } catch (error) {
    if (error instanceof OpenServiceMissingServiceError) {
      return undefined;
    }
    throw error;
  }
}

/**
 * Component payload loads throw when an id has no component entry in the index. Standalone docs ids
 * and ids that don't exist at all both land there, and both are answered by absence rather than a
 * failure, so the typed error becomes `undefined`.
 */
async function loadOptionalComponentPayload<T>(
  load: Promise<T | undefined>
): Promise<T | undefined> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof OpenServiceDocgenMissingComponentError) {
      return undefined;
    }
    throw error;
  }
}

export function createServiceDocsAccess({ getService }: ServiceDocsAccessOptions): DocsAccess {
  const getDocgen = () => getService<DocgenService>('core/docgen', { internal: true });
  const getStoryDocs = () => getService<StoryDocsService>('core/story-docs', { internal: true });
  const getMdx = () => tryGetService<MdxService>(getService, MDX_SERVICE_ID);
  // A command, so an attached caller gets the answer from the instance's index instead of building
  // one. Asked on every call, which keeps the toolset in lock-step with HMR.
  const getManifestIndex = (input?: { withStoryIds: boolean }) =>
    getDocgen().commands.manifestIndex(input);

  async function listComponents(
    entries: ManifestIndex['components'],
    withStoryIds: boolean
  ): Promise<Record<string, ComponentManifestV1>> {
    // Every component must be listed even without a prior extraction, so load rather than read.
    // A listing shows no props, so it asks for the detail that needs no type checker.
    const allDocgen = await getDocgen().queries.docgenForAllComponents.loaded({
      detail: 'basic',
      scope: 'manifest',
    });

    const components: Record<string, ComponentManifestV1> = {};
    for (const { id, storyBased, stories } of entries) {
      const payload = readComponent(allDocgen, id);
      components[id] = {
        id,
        name: payload?.name ?? id,
        ...(payload?.description !== undefined ? { description: payload.description } : {}),
        ...(payload?.summary !== undefined ? { summary: payload.summary } : {}),
        ...(withStoryIds && storyBased ? { stories: stories ?? [] } : {}),
      };
    }

    return components;
  }

  async function listDocs(entries: ManifestIndex['docs']): Promise<Record<string, DocV1>> {
    if (entries.length === 0) {
      return {};
    }

    const allMdx = (await getMdx()?.queries.mdxForAllComponents.loaded()) ?? {};

    const docs: Record<string, DocV1> = {};
    for (const { id, name, title } of entries) {
      // The name and title come from the index entry: it exists even when the MDX service does not.
      const payload = allMdx[id]?.docs?.[id];
      docs[id] = {
        id,
        name,
        title,
        ...(payload?.summary !== undefined ? { summary: payload.summary } : {}),
      };
    }

    return docs;
  }

  async function resolveComponent({
    id,
    attachedDocIds,
  }: ManifestIndex['components'][number]): Promise<ResolvedDocsEntry> {
    const mdx = getMdx();
    const [docgenPayload, storyDocsPayload] = await Promise.all([
      loadOptionalComponentPayload(getDocgen().queries.docgen.loaded({ id, scope: 'manifest' })),
      loadOptionalComponentPayload(
        getStoryDocs().queries.storyDocs.loaded({ id, scope: 'manifest' })
      ),
    ]);

    const mdxPayload =
      attachedDocIds.length > 0 && mdx
        ? await loadOptionalComponentPayload(mdx.queries.mdxForComponent.loaded({ id }))
        : undefined;
    const docs = selectAttachedDocs(attachedDocIds, mdxPayload);

    const core: CoreDocgenComponent = {
      ...docgenPayload,
      id,
      name: docgenPayload?.name ?? id,
      ...(storyDocsPayload?.stories ? { stories: storyDocsPayload.stories } : {}),
      ...(storyDocsPayload?.import ? { import: storyDocsPayload.import } : {}),
      ...(docs ? { docs } : {}),
    };

    return { kind: 'component', component: adaptCoreComponent(core) };
  }

  async function resolveStandaloneDoc(id: string): Promise<ResolvedDocsEntry | undefined> {
    const mdx = getMdx();
    const payload = mdx
      ? await loadOptionalComponentPayload(mdx.queries.mdxForComponent.loaded({ id }))
      : undefined;
    const doc = payload?.docs?.[id];
    return doc ? { kind: 'doc', doc: adaptCoreDoc(doc) } : undefined;
  }

  return {
    async list({ withStoryIds }) {
      // The index names every story, so listing story ids runs no story-docs extraction.
      const manifestIndex = await getManifestIndex(withStoryIds ? { withStoryIds } : undefined);
      const [components, docs] = await Promise.all([
        listComponents(manifestIndex.components, withStoryIds),
        listDocs(manifestIndex.docs),
      ]);
      return toShallowManifests(components, docs);
    },

    // A component is named by the last segment of its title, the name the React manifest falls back
    // to, so that suggesting close ids never runs docgen for every component.
    async listNames() {
      const manifestIndex = await getManifestIndex();
      return [
        ...manifestIndex.components.map(({ id, title }) => ({
          id,
          name: title.split('/').at(-1)!.replace(/\s+/g, ''),
        })),
        ...manifestIndex.docs.map(({ id, title }) => ({ id, name: title })),
      ];
    },

    // The stories come from the index, and their snippets and the component's name and import from
    // story docs, so a story is shown without docgen. Without story docs it has no snippet.
    async resolveStories(id) {
      const manifestIndex = await getManifestIndex({ withStoryIds: true });
      const component = manifestIndex.components.find((entry) => entry.id === id);
      if (!component) {
        return undefined;
      }
      const storyDocs = await loadOptionalComponentPayload(
        getStoryDocs().queries.storyDocs.loaded({ id, scope: 'manifest' })
      );
      return {
        kind: 'component',
        component: adaptCoreComponent({
          id,
          name: storyDocs?.name ?? id,
          import: storyDocs?.import,
          stories: (component.stories ?? []).map((story) => ({
            ...story,
            ...storyDocs?.stories[story.id],
          })),
        }),
      };
    },

    async resolve(id) {
      const manifestIndex = await getManifestIndex();

      if (manifestIndex.docs.some((doc) => doc.id === id)) {
        return resolveStandaloneDoc(id);
      }
      const component = manifestIndex.components.find((entry) => entry.id === id);
      return component ? resolveComponent(component) : undefined;
    },
  };
}
