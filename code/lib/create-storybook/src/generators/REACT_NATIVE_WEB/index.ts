import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { ProjectType, cliStoriesTargetPath } from 'storybook/internal/cli';
import { SupportedBuilder, SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';
import type { FrameworkOptions } from '../types.ts';

// Export as module
export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.REACT_NATIVE_WEB,
    renderer: SupportedRenderer.REACT,
    framework: SupportedFramework.REACT_NATIVE_WEB_VITE,
    builderOverride: SupportedBuilder.VITE,
  },
  configure: async (): Promise<FrameworkOptions> => {
    const extraPackages = ['vite', 'react-native-web'];

    return {
      extraPackages,
      afterCopyTemplates: async () => {
        try {
          const targetPath = await cliStoriesTargetPath();
          const cssFiles = (await readdir(targetPath)).filter((f) => f.endsWith('.css'));
          await Promise.all(cssFiles.map((f) => rm(join(targetPath, f))));
        } catch {
          // Silent fail if CSS cleanup fails - not critical
        }
      },
    };
  },
});
