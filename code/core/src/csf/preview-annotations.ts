import backgroundsAnnotations from '../backgrounds/preview.ts';
import highlightAnnotations from '../highlight/preview.ts';
import measureAnnotations from '../measure/preview.ts';
import outlineAnnotations from '../outline/preview.ts';
import docgenAnnotations from '../shared/open-service/services/docgen/preview.ts';
import storyDocsAnnotations from '../shared/open-service/services/story-docs/preview.ts';

/**
 * Core annotations that are only used by the Storybook preview UI and server-backed docs/docgen
 * services. Kept in a separate entrypoint so `@storybook/addon-vitest` can alias it to an empty
 * stub and avoid loading these modules (and their open-service / docs-tools dependencies) into
 * every story test iframe.
 */
export function getPreviewOnlyCoreAnnotations() {
  return [
    // @ts-expect-error CJS fallback
    (measureAnnotations.default ?? measureAnnotations)(),
    // @ts-expect-error CJS fallback
    (backgroundsAnnotations.default ?? backgroundsAnnotations)(),
    // @ts-expect-error CJS fallback
    (highlightAnnotations.default ?? highlightAnnotations)(),
    // @ts-expect-error CJS fallback
    (outlineAnnotations.default ?? outlineAnnotations)(),
    // @ts-expect-error CJS fallback
    (docgenAnnotations.default ?? docgenAnnotations)(),
    // @ts-expect-error CJS fallback
    (storyDocsAnnotations.default ?? storyDocsAnnotations)(),
  ];
}

let ansiConverterPromise: Promise<{ toHtml: (input: string) => string }> | undefined;

export function getAnsiToHtmlConverter() {
  ansiConverterPromise ??= import('ansi-to-html').then(({ default: AnsiToHtml }) => {
    return new AnsiToHtml({ escapeXML: true });
  });
  return ansiConverterPromise;
}
