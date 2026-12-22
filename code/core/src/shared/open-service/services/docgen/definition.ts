import type { StrictArgTypes } from 'storybook/internal/types';

import * as v from 'valibot';

import { defineService } from 'storybook/open-service';
import type { ServiceInstanceOf } from '../../types.ts';
import { getOwn } from '../../plain-object.ts';
import { readComponent } from '../component-state-key.ts';
import { covers } from '../extraction-detail.ts';
import type { DocgenDetail, DocgenPayload } from './types.ts';
import { docgenQueryStaticPath } from './paths.ts';

export type DocgenScope = 'all' | 'manifest';

const docgenDetailSchema = v.picklist(['basic', 'full']);
const docgenScopeSchema = v.picklist(['all', 'manifest']);
// A payload without the field is full: an older Storybook in a composition stores none.
export const detailOf = (payload: { detail?: DocgenDetail }): DocgenDetail =>
  payload.detail ?? 'full';
const docgenInputSchema = v.object({
  id: v.string(),
  detail: v.optional(docgenDetailSchema),
  scope: v.optional(docgenScopeSchema),
});
const allDocgenInputSchema = v.optional(
  v.object({
    detail: v.optional(docgenDetailSchema),
    scope: v.optional(docgenScopeSchema),
  })
);
// Typed as `StrictArgTypes` (a static Storybook construct) but validated loosely: spelling out the
// full recursive valibot shape is deferred, so this only checks "is a plain object" at runtime
// while keeping the payload's `argTypes` typed for consumers.
const argTypesSchema = v.custom<StrictArgTypes>(
  (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
);

export type ManifestIndex = {
  components: Array<{
    id: string;
    title: string;
    // False when only attached docs represent the component.
    storyBased: boolean;
    attachedDocIds: string[];
    // The name and id of each story with the manifest tag, when story ids were asked for.
    stories?: Array<{ id: string; name: string }>;
  }>;
  docs: Array<{ id: string; name: string; title: string }>;
};

// Annotated so the service's declaration carries the named type instead of the expanded schema,
// which the bundled `.d.ts` would otherwise repeat for every reference to the service.
const manifestIndexSchema: v.GenericSchema<ManifestIndex> = v.object({
  components: v.array(
    v.object({
      id: v.string(),
      title: v.string(),
      storyBased: v.boolean(),
      attachedDocIds: v.array(v.string()),
      stories: v.optional(v.array(v.object({ id: v.string(), name: v.string() }))),
    })
  ),
  docs: v.array(v.object({ id: v.string(), name: v.string(), title: v.string() })),
});

type DocgenServiceState = {
  /** Extracted docgen keyed by component id. Holds manifest payloads when a component is split. */
  components: Record<string, DocgenPayload>;
  /** Full-index docgen payloads for components whose full-index entry differs from their manifest entry. */
  nonManifestComponents?: Record<string, DocgenPayload>;
  /** Marks component ids that have distinct manifest and full-index entries. */
  split?: Record<string, true>;
};

const docgenErrorSchema = v.object({
  name: v.string(),
  message: v.string(),
});

const docgenJsDocTagsSchema = v.record(v.string(), v.array(v.string()));

/** Shared docgen fields on top-level component docgen entries. */
const docgenComponentFields = {
  name: v.string(),
  path: v.string(),
  description: v.optional(v.string()),
  summary: v.optional(v.string()),
  jsDocTags: docgenJsDocTagsSchema,
  argTypes: v.optional(argTypesSchema),
  error: v.optional(docgenErrorSchema),
};

/** Shared docgen fields on subcomponent docgen entries (includes per-subcomponent import). */
const docgenSubcomponentFields = {
  ...docgenComponentFields,
  import: v.optional(v.string()),
};

/**
 * Subcomponent docgen schema.
 *
 * Uses {@link v.looseObject} so provider-specific docgen engine output (for example
 * `reactComponentMeta`) validates without listing every framework integration field in core.
 */
const docgenSubcomponentSchema = v.looseObject(docgenSubcomponentFields);

/**
 * Top-level component docgen payload schema.
 *
 * Uses {@link v.looseObject} for the same reason as {@link docgenSubcomponentSchema}: the open
 * service owns the portable manifest contract while renderers attach engine-specific keys.
 */
const docgenPayloadSchema = v.looseObject({
  id: v.string(),
  detail: v.optional(docgenDetailSchema),
  ...docgenComponentFields,
  subcomponents: v.optional(v.record(v.string(), docgenSubcomponentSchema)),
});

const docgenOutputSchema = v.optional(docgenPayloadSchema);

// Annotated for the same reason as `manifestIndexSchema`.
const manyDocgenInputSchema: v.GenericSchema<{
  ids: string[];
  detail?: DocgenDetail;
  scope?: DocgenScope;
}> = v.object({
  ids: v.array(v.string()),
  detail: v.optional(docgenDetailSchema),
  scope: v.optional(docgenScopeSchema),
});
const docgenPayloadsSchema: v.GenericSchema<DocgenPayload[]> = v.array(docgenPayloadSchema);

/**
 * Definition for the `core/docgen` open service.
 *
 * The service carries only provider-extracted docgen (component name, description, props, JSDoc
 * tags, and the renderer-converted argTypes). Story/meta/project custom argTypes are NOT stored
 * here — consumers layer those in from their own sources (the docs blocks resolve the prepared
 * meta/story locally; the manager Controls panel reads them from the `STORY_PREPARED` channel).
 *
 * The query is a thin synchronous read of one entry in `state.components` — it returns undefined
 * when nothing has been extracted yet rather than throwing, matching the open-service convention
 * for sync reads. A caller that needs no props asks for `detail: 'basic'`, which a renderer reads
 * from source. State holds one payload per component, at the fullest detail asked for so far, and
 * a query returns only a payload that covers the detail it is asked for. The real work — story index lookup, provider invocation, error handling — lives in
 * the `extractDocgen` command, whose body is supplied at registration time because it needs to
 * close over the server-only story index and the composed `experimental_docgenProvider` chain.
 * The query's `load` hook calls `extractDocgen`, so `docgen.loaded()` is the awaitable form and
 * surfaces extraction errors. `docgenForAllComponents` delegates to the `extractAllDocgen`
 * command, whose handler is supplied at registration because it needs the story index.
 *
 * `manifestIndex` stores nothing: it answers from the story index which components and
 * standalone docs the Storybook publishes, so an attached CLI asks the instance instead of
 * building that index itself.
 */
export const docgenServiceDef = defineService({
  id: 'core/docgen',
  internal: true,
  description:
    'Component documentation (name, description, props, JSDoc tags) keyed by component id.',
  initialState: { components: {} } as DocgenServiceState,
  queries: {
    docgen: {
      description:
        'Returns the docgen payload for one component id, or undefined when not loaded at the detail asked for.',
      input: docgenInputSchema,
      output: docgenOutputSchema,
      handler: ({ id, detail = 'full', scope = 'all' }, ctx) => {
        const { components, nonManifestComponents, split } = ctx.self.state;
        const payload =
          scope === 'all' && split && readComponent(split, id)
            ? nonManifestComponents && readComponent(nonManifestComponents, id)
            : readComponent(components, id);
        return payload && covers(detailOf(payload), detail) ? payload : undefined;
      },
      load: async (input, ctx) => {
        await ctx.self.commands.extractDocgen(input);
      },
      staticPath: (input) => docgenQueryStaticPath(input.id),
    },
    docgenForAllComponents: {
      description:
        'Returns the docgen payloads of the components in the story index that are loaded at the detail asked for.',
      input: allDocgenInputSchema,
      output: v.record(v.string(), docgenPayloadSchema),
      handler: (input, ctx) => {
        const { components, nonManifestComponents, split } = ctx.self.state;
        const scope = input?.scope ?? 'all';
        const selected =
          scope === 'manifest' || !split
            ? components
            : (() => {
                const merged: Record<string, DocgenPayload> = {};
                for (const [key, payload] of Object.entries(components)) {
                  if (!getOwn(split, key)) {
                    merged[key] = payload;
                  }
                }
                if (nonManifestComponents) {
                  for (const [key, payload] of Object.entries(nonManifestComponents)) {
                    if (getOwn(split, key)) {
                      merged[key] = payload;
                    }
                  }
                }
                return merged;
              })();
        // Every stored payload covers basic detail.
        return input?.detail === 'basic'
          ? selected
          : Object.fromEntries(
              Object.entries(selected).filter(([, payload]) => detailOf(payload) === 'full')
            );
      },
      load: async (input, ctx) => {
        await ctx.self.commands.extractAllDocgen(input);
      },
    },
  },
  commands: {
    extractDocgen: {
      description:
        'Resolves the story entry for a component id, runs the registered provider chain, writes the result into state, and returns it (or undefined when no provider produced docgen).',
      input: docgenInputSchema,
      output: docgenOutputSchema,
      // Handler is supplied at registration time so it can close over the story index and the
      // composed experimental_docgenProvider chain.
    },
    extractManyDocgen: {
      description:
        'Extracts docgen for the given component ids, each as `extractDocgen` does, in one call of the provider chain. Returns the payloads there are: a component that failed or has no docgen is left out.',
      input: manyDocgenInputSchema,
      output: docgenPayloadsSchema,
      // Handler is supplied at registration time so it can close over the story index.
    },
    extractAllDocgen: {
      description:
        'Extracts docgen for every component id in the story index, in one call of the provider chain. At basic detail, it extracts only the components that have no payload yet.',
      input: allDocgenInputSchema,
      output: v.void(),
      // Handler is supplied at registration time so it can close over the story index.
    },
    // Temporary: answering from the story index is not the docgen service's job. The command lives
    // here only until the story index itself is served by the open services, and goes away then.
    manifestIndex: {
      description:
        'Returns the components and standalone docs the story index publishes to manifests, in index order. Stores nothing: the story index is the only copy.',
      input: v.optional(v.object({ withStoryIds: v.boolean() })),
      output: manifestIndexSchema,
      // Handler is supplied at registration time so it can close over the story index.
    },
  },
});

export type DocgenService = ServiceInstanceOf<typeof docgenServiceDef>;
