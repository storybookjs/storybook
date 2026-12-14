import { getFrameworkName } from 'storybook/internal/common';
import { STORY_HOT_UPDATED } from 'storybook/internal/core-events';
import type { Options } from 'storybook/internal/types';

import { genImport } from 'knitwork';
import { normalize } from 'pathe';
import { dedent } from 'ts-dedent';

import { VIRTUAL_ID as PROJECT_ANNOTATIONS_VIRTUAL_ID } from './plugins/storybook-project-annotations-plugin.ts';
import { previewRuntimePath } from './utils/preview-runtime-path.ts';
import { SB_VIRTUAL_FILES } from './virtual-file-names.ts';

export async function generateModernIframeScriptCode(options: Options) {
  const [frameworkName, docsPreviewAnnotations] = await Promise.all([
    getFrameworkName(options),
    options.presets.apply<string[]>('internal_docsPreviewAnnotations', [], options),
  ]);

  return generateModernIframeScriptCodeFromPreviews({
    frameworkName,
    docsPreviewAnnotations,
  });
}

export async function generateModernIframeScriptCodeFromPreviews(options: {
  frameworkName: string;
  docsPreviewAnnotations?: string[];
}) {
  const { frameworkName, docsPreviewAnnotations = [] } = options;

  const generateHMRHandler = (): string => {
    // Web components are not compatible with HMR, so disable HMR, reload page instead.
    if (frameworkName === '@storybook/web-components-vite') {
      return dedent`
      if (import.meta.hot) {
        import.meta.hot.decline();
      }`.trim();
    }

    return dedent`
    if (import.meta.hot) {
      import.meta.hot.on('vite:afterUpdate', () => {
        window.__STORYBOOK_PREVIEW__.channel.emit('${STORY_HOT_UPDATED}');
      });

      import.meta.hot.accept('${SB_VIRTUAL_FILES.VIRTUAL_STORIES_FILE}', (newModule) => {
        // Vite passes undefined when the updated module failed to load (e.g. a syntax error in a
        // story file). Keep the current importFn until a later update succeeds.
        if (!newModule) {
          return;
        }
        // importFn has changed so we need to patch the new one in
        window.__STORYBOOK_PREVIEW__.onStoriesChanged({ importFn: newModule.importFn });
      });
    }`.trim();
  };

  // These entries register themselves, and a preview made with `definePreview` composes what is
  // registered when it is first imported, which is by the project annotations module below.
  const docsImports = docsPreviewAnnotations
    .map((entry) => `${genImport(normalize(entry))}\n`)
    .join('');

  /**
   * This code is largely taken from
   * https://github.com/storybookjs/storybook/blob/d1195cbd0c61687f1720fefdb772e2f490a46584/builders/builder-webpack4/src/preview/virtualModuleModernEntry.js.handlebars
   * Some small tweaks were made to `getProjectAnnotations` (since `import()` needs to be resolved
   * asynchronously) and the HMR implementation has been tweaked to work with Vite.
   *
   * @todo Inline variable and remove `noinspection`
   */
  const code = dedent`
  import { setup } from '${previewRuntimePath}';
  
  import '${SB_VIRTUAL_FILES.VIRTUAL_ADDON_SETUP_FILE}';
  
  setup();
  
  ${docsImports}import { PreviewWeb } from 'storybook/preview-api';
  import { importFn } from '${SB_VIRTUAL_FILES.VIRTUAL_STORIES_FILE}';
  import { getProjectAnnotations } from '${PROJECT_ANNOTATIONS_VIRTUAL_ID}';
    
  window.__STORYBOOK_PREVIEW__ = window.__STORYBOOK_PREVIEW__ || new PreviewWeb(importFn, getProjectAnnotations);
  
  window.__STORYBOOK_STORY_STORE__ = window.__STORYBOOK_STORY_STORE__ || window.__STORYBOOK_PREVIEW__.storyStore;
  
  ${generateHMRHandler()};
  
  `.trim();
  return code;
}
