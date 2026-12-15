import MagicString from 'magic-string';
import type { EnvironmentModuleNode, Plugin } from 'vite';

import { getResolvedVirtualModuleId } from '../virtual-file-names.ts';
import { VIRTUAL_ID as PROJECT_ANNOTATIONS_VIRTUAL_ID } from './storybook-project-annotations-plugin.ts';

const PROJECT_ANNOTATIONS_ID = getResolvedVirtualModuleId(PROJECT_ANNOTATIONS_VIRTUAL_ID);
const refreshValidation = 'validateRefreshBoundaryAndEnqueueUpdate';
const hmrAccept = 'import.meta.hot.accept';

function isPreviewDependency(mod: EnvironmentModuleNode | undefined) {
  const queue = mod ? [mod] : [];
  const seen = new Set(queue);
  for (const node of queue) {
    for (const importer of node.importers) {
      if (importer.id === PROJECT_ANNOTATIONS_ID) {
        return true;
      }
      if (!seen.has(importer)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return false;
}

// Storybook calls preview annotations such as decorators as plain functions, which React Refresh
// cannot swap in place, so their updates have to reach the project annotations module.
export function stripPreviewHMRBoundary() {
  // Modules transformed before Vite recorded a preview importer for them
  const keptBoundaries = new Set<string>();

  return {
    name: 'storybook:strip-preview-hmr-boundary-plugin',
    apply: 'serve',
    enforce: 'post',
    transform: {
      filter: { code: refreshValidation },
      handler(src, id) {
        const validationIndex = src.indexOf(refreshValidation);
        const acceptIndex =
          validationIndex === -1 ? -1 : src.lastIndexOf(hmrAccept, validationIndex);
        if (acceptIndex === -1 || this.environment.mode !== 'dev') {
          return undefined;
        }
        if (!isPreviewDependency(this.environment.moduleGraph.getModuleById(id))) {
          keptBoundaries.add(id);
          return undefined;
        }
        keptBoundaries.delete(id);

        const s = new MagicString(src);
        s.overwrite(acceptIndex, acceptIndex + hmrAccept.length, '(function hmrBoundaryNoop(){})');

        return {
          code: s.toString(),
          map: s.generateMap({ hires: true, source: id }).toString(),
        };
      },
    },
    hotUpdate({ modules }) {
      const hasStaleBoundary = modules.some(
        (mod) => mod.id !== null && keptBoundaries.has(mod.id) && isPreviewDependency(mod)
      );
      if (!hasStaleBoundary) {
        return undefined;
      }
      this.environment.hot.send({ type: 'full-reload' });
      return [];
    },
  } satisfies Plugin;
}
