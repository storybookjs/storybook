/** Internal entry `@storybook/vue3/internal/docgen`: the Vue docgen surface the docgen harness exercises. */
export { extractArgTypes } from './component-docgen/arg-types/extractArgTypes.ts';
export { generateSourceCode } from './story-docs/source-decorator/sourceDecorator.ts';
export { buildApiDescription } from './component-docgen/api-description/api-description.ts';
export { createNamedTypeDetailResolver } from './component-docgen/arg-types/named-type-detail.ts';
export {
  CHECKER_OPTIONS,
  collectComponentMetaSources,
} from './component-docgen/component-meta/component-meta.ts';
export { fillVolarMetaGaps } from './component-docgen/component-meta/fill-meta-gaps.ts';
export { buildStoryDocsPayload } from './story-docs/build-story-docs.ts';
export { buildDocgenPayload, type BuildDocgenContext } from './component-docgen/build-docgen.ts';
