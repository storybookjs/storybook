import { describe, expect, it } from 'vitest';

import { join, normalize } from 'pathe';
import type { ModuleNode } from 'vite';

import {
  type ViteBundleLike,
  collectBuiltStoryCssMap,
  collectDevStoryCssIds,
} from './story-style-isolation-plugin.ts';

function createMockModule(
  id: string,
  options: { code?: string; importedModules?: ModuleNode[] } = {}
): ModuleNode {
  return {
    id,
    importedModules: new Set(options.importedModules ?? []),
    transformResult: options.code !== undefined ? { code: options.code } : null,
  } as unknown as ModuleNode;
}

describe('storyStyleIsolationPlugin helpers', () => {
  describe('collectDevStoryCssIds', () => {
    it('collects direct and transitive CSS modules injected via Vite updateStyle and excludes ?inline', () => {
      const cwd = normalize('/project');
      const storyId = normalize(join(cwd, 'src/Story1.stories.ts'));
      const buttonId = normalize(join(cwd, 'src/Button.tsx'));
      const buttonCssId = normalize(join(cwd, 'src/Button.css'));
      const fooLessId = normalize(join(cwd, 'src/foo.less'));
      const inlineCssId = normalize(join(cwd, 'src/inline.css?inline'));

      const buttonCssMod = createMockModule(buttonCssId, {
        code: '__vite__updateStyle("/project/src/Button.css", ".btn{}")',
      });
      const fooLessMod = createMockModule(fooLessId, {
        code: '__vite__updateStyle("/project/src/foo.less", "body{}")',
      });
      const inlineCssMod = createMockModule(inlineCssId, {
        code: 'export default ".inline{}"',
      });
      const buttonMod = createMockModule(buttonId, {
        code: 'export const Button = () => null;',
        importedModules: [buttonCssMod],
      });
      const storyMod = createMockModule(storyId, {
        code: 'export default {};',
        importedModules: [buttonMod, fooLessMod, inlineCssMod],
      });

      const idToModuleMap = new Map<string, ModuleNode>([
        [storyId, storyMod],
        [buttonId, buttonMod],
        [buttonCssId, buttonCssMod],
        [fooLessId, fooLessMod],
        [inlineCssId, inlineCssMod],
      ]);

      const mockServer = {
        moduleGraph: {
          idToModuleMap,
          getModuleById: (id: string) => idToModuleMap.get(id),
        },
      } as unknown as Parameters<typeof collectDevStoryCssIds>[0];

      const cssIds = collectDevStoryCssIds(mockServer, './src/Story1.stories.ts', cwd);
      expect(cssIds).toEqual([fooLessId, buttonCssId]);
    });

    it('returns an empty list when the story module is not in the module graph', () => {
      const mockServer = {
        moduleGraph: {
          idToModuleMap: new Map(),
          getModuleById: () => undefined,
        },
      } as unknown as Parameters<typeof collectDevStoryCssIds>[0];

      expect(collectDevStoryCssIds(mockServer, './src/Missing.stories.ts', '/project')).toEqual([]);
    });
  });

  describe('collectBuiltStoryCssMap', () => {
    it('collects transitive chunk CSS per story while excluding entry chunk global CSS', () => {
      const cwd = normalize('/project');
      const story1Abs = normalize(join(cwd, 'src/Story1.stories.ts'));
      const story2Abs = normalize(join(cwd, 'src/Story2.stories.ts'));
      const buttonAbs = normalize(join(cwd, 'src/Button.tsx'));

      const bundle: ViteBundleLike = {
        'assets/iframe.js': {
          type: 'chunk',
          fileName: 'assets/iframe.js',
          isEntry: true,
          imports: [],
          moduleIds: [normalize(join(cwd, '.storybook/preview.ts'))],
          viteMetadata: {
            importedCss: new Set(['assets/global.css']),
          },
        },
        'assets/Button.js': {
          type: 'chunk',
          fileName: 'assets/Button.js',
          isEntry: false,
          imports: [],
          moduleIds: [buttonAbs],
          viteMetadata: {
            importedCss: new Set(['assets/Button.css']),
          },
        },
        'assets/Story1.stories.js': {
          type: 'chunk',
          fileName: 'assets/Story1.stories.js',
          isEntry: false,
          facadeModuleId: story1Abs,
          imports: ['assets/Button.js', 'assets/iframe.js'],
          moduleIds: [story1Abs],
          viteMetadata: {
            importedCss: new Set(['assets/Story1.css', 'assets/global.css']),
          },
        },
        'assets/Story2.stories.js': {
          type: 'chunk',
          fileName: 'assets/Story2.stories.js',
          isEntry: false,
          facadeModuleId: story2Abs,
          imports: ['assets/Button.js'],
          moduleIds: [story2Abs],
          viteMetadata: {
            importedCss: new Set(['assets/Story2.css']),
          },
        },
      };

      const result = collectBuiltStoryCssMap(
        bundle,
        ['./src/Story1.stories.ts', './src/Story2.stories.ts'],
        cwd
      );

      expect(result).toEqual({
        './src/Story1.stories.ts': ['assets/Story1.css', 'assets/Button.css'],
        './src/Story2.stories.ts': ['assets/Story2.css', 'assets/Button.css'],
      });
    });
  });
});
