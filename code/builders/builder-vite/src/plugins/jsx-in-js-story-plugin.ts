import type { Plugin } from 'vite';

type TransformerOptions = { include?: unknown; exclude?: unknown } | false | undefined;

/**
 * Explains why a `.js` story file with JSX fails to build.
 *
 * Vite 8 reports a bare `[PARSE_ERROR] Unexpected JSX expression` for it, and the plugin that adds
 * the hint after parsing never runs. The file is checked first, before Vite parses it. Files that
 * the project's own transform already handles, such as `.js` files with a JSX loader, are skipped.
 */
export async function jsxInJsStoryPlugin() {
  const { createFilter } = await import('vite');

  const include = [/\.stories\.js$/];
  const filter = createFilter(include);
  let isTransformed = (_id: string) => false;

  return {
    name: 'storybook:jsx-in-js-story-plugin',
    enforce: 'pre',
    configResolved(config) {
      // `oxc` is Vite 8 and `esbuild` is Vite 7 and older, so neither is in every type definition.
      const { oxc, esbuild } = config as unknown as Record<string, TransformerOptions>;
      const filters = [oxc, esbuild].flatMap((options) =>
        options && options.include
          ? [createFilter(options.include as string, options.exclude as string)]
          : []
      );
      isTransformed = (id) => filters.some((matches) => matches(id));
    },
    transform: {
      filter: { id: include },
      handler(code: string, id: string) {
        if (!filter(id) || isTransformed(id)) {
          return undefined;
        }

        try {
          this.parse(code);
        } catch (error) {
          // The hint uses Vite's wording so dev and build give the same advice.
          // Rollup adds the file, location and code frame from the separate `pos` argument.
          this.error(
            {
              message:
                'Failed to parse the story file. If you are using JSX, make sure to name the file with the .jsx or .tsx extension.',
              cause: error,
            },
            (error as { pos?: number }).pos
          );
        }
        return undefined;
      },
    },
  } satisfies Plugin;
}
