import type { EnvironmentModuleNode, Plugin } from 'vite';

import { getResolvedVirtualModuleId } from '../virtual-file-names.ts';
import { VIRTUAL_ID as PROJECT_ANNOTATIONS_VIRTUAL_ID } from './storybook-project-annotations-plugin.ts';

const PROJECT_ANNOTATIONS_ID = getResolvedVirtualModuleId(PROJECT_ANNOTATIONS_VIRTUAL_ID);

/**
 * Walks the importers of `mod` and returns the preview annotation modules it reaches: the modules
 * that the project annotations module imports and accepts.
 */
export function findPreviewAnnotationModules(mod: EnvironmentModuleNode) {
  const annotationModules = new Set<EnvironmentModuleNode>();
  const queue = [mod];
  const seen = new Set(queue);
  for (const node of queue) {
    for (const importer of node.importers) {
      if (importer.id === PROJECT_ANNOTATIONS_ID) {
        if (importer.acceptedHmrDeps.has(node)) {
          annotationModules.add(node);
        }
      } else if (!seen.has(importer)) {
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
 * the changed module's own boundary still handles it, so Fast Refresh keeps working.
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
