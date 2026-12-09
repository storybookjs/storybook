import type { BuildEntries } from '../../../scripts/build/utils/entry-utils.ts';

const config: BuildEntries = {
  entries: {
    browser: [
      {
        exportEntries: ['./internal/register-print-hole'],
        entryPoint: './src/docs/register-print-hole.ts',
        dts: false,
      },
      {
        exportEntries: ['.'],
        entryPoint: './src/index.ts',
      },
      {
        exportEntries: ['./entry-preview'],
        entryPoint: './src/entry-preview.ts',
        dts: false,
      },
      {
        exportEntries: ['./entry-preview-docs'],
        entryPoint: './src/entry-preview-docs.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/svelte-csf/create-runtime-stories'],
        entryPoint: './src/svelte-csf/runtime/create-runtime-stories.ts',
      },
      {
        exportEntries: ['./internal/svelte-csf/component-helpers'],
        entryPoint: './src/svelte-csf/runtime/component-helpers.ts',
      },
    ],
    node: [
      {
        exportEntries: ['./preset'],
        entryPoint: './src/preset.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/docgen-engine'],
        entryPoint: './src/docgen/component-docgen/svelte2tsx/generate-docgen.ts',
      },
      {
        exportEntries: ['./internal/docgen-worker'],
        entryPoint: './src/docgen/docgen-worker.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/svelte-csf/addon-check'],
        entryPoint: './src/svelte-csf/addon-check.ts',
      },
      {
        exportEntries: ['./internal/svelte-csf/indexer'],
        entryPoint: './src/svelte-csf/indexer/index.ts',
      },
      {
        exportEntries: ['./internal/svelte-csf/transform'],
        entryPoint: './src/svelte-csf/compiler/transform.ts',
      },
    ],
  },
  extraOutputs: {
    './internal/PreviewRender.svelte': './static/PreviewRender.svelte',
    './internal/DecoratorHandler.svelte': './static/DecoratorHandler.svelte',
    './internal/AddStorybookIdDecorator.svelte': './static/AddStorybookIdDecorator.svelte',
    './internal/TypedMarkup.svelte': './static/TypedMarkup.svelte',
    './internal/createReactiveProps': './static/createReactiveProps.svelte.js',
    './internal/svelte-csf/Story.svelte': './static/svelte-csf/Story.svelte',
    './internal/svelte-csf/StoriesExtractor.svelte': './static/svelte-csf/StoriesExtractor.svelte',
    './internal/svelte-csf/StoryRenderer.svelte': './static/svelte-csf/StoryRenderer.svelte',
    './internal/svelte-csf/contexts/extractor': './static/svelte-csf/contexts/extractor.svelte.js',
    './internal/svelte-csf/contexts/renderer': './static/svelte-csf/contexts/renderer.svelte.js',
  },
};

export default config;
