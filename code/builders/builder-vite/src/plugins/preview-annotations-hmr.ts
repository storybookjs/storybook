import { type EnvironmentModuleNode, isCSSRequest, type Plugin } from 'vite';

import { RESOLVED_VIRTUAL_ID as PROJECT_ANNOTATIONS_ID } from './storybook-project-annotations-plugin.ts';

/**
 * Walks the importers of `mod` and returns the preview annotation modules it reaches: the modules
 * that the project annotations module imports and accepts.
 *
 * The walk stops at CSS modules. A CSS module is its own HMR boundary and the annotations hold no
 * value from it, but it can still reach the preview: a global stylesheet imported by the preview
 * file, or a Tailwind v4 stylesheet that lists every scanned source file as a dependency.
 */
export function findPreviewAnnotationModules(mod: EnvironmentModuleNode) {
  const annotationModules = new Set<EnvironmentModuleNode>();
  if (isCSSRequest(mod.url)) {
    return annotationModules;
  }
  const queue = [mod];
  const seen = new Set(queue);
  for (const node of queue) {
    for (const importer of node.importers) {
      if (importer.id === PROJECT_ANNOTATIONS_ID) {
        if (importer.acceptedHmrDeps.has(node)) {
          annotationModules.add(node);
        }
      } else if (!seen.has(importer) && !isCSSRequest(importer.url)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return annotationModules;
}

/**
 * Storybook calls preview annotations such as decorators as plain functions. When a module they
 * import is an HMR boundary of its own (a React Refresh boundary, for example), Vite stops the
 * update there and the project annotations are never re-composed, so stories keep the old
 * decorator.
 *
 * This plugin adds the preview annotation modules above each changed module to the update. Vite
 * then also propagates an update to the project annotations module, which re-applies them, while
 * the changed module's own HMR boundary still handles the changed module. Re-applying the
 * annotations re-renders the story, so its state is not kept for these edits. Modules that don't
 * reach a preview annotation module, such as components used only by stories, update as before.
 */
export function previewAnnotationsHMR() {
  return {
    name: 'storybook:preview-annotations-hmr-plugin',
    apply: 'serve',
    hotUpdate({ modules }) {
      const updated = new Set(modules);
      for (const mod of modules) {
        for (const annotationModule of findPreviewAnnotationModules(mod)) {
          updated.add(annotationModule);
        }
      }
      return updated.size === modules.length ? undefined : [...updated];
    },
  } satisfies Plugin;
}
