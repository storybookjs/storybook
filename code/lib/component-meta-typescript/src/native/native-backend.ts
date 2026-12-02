import {
  type DocgenRootSelector,
  createDocgenRootSelector,
} from 'storybook/internal/component-meta';
import type { API, RawCompilerOptions } from 'typescript-native/sync';

import type { ComponentMetaBackend } from '../component-meta-backend.ts';
import type { NativeCommandLine, NativeProject } from './native-project.ts';
import {
  type NativeDocgenTypeScript,
  type NativeTypeScriptModules,
  createNativeDocgenTypeScript,
} from './native-typescript.ts';

type NativeProjectClass<Project extends NativeProject> = new (
  api: API,
  typescript: NativeDocgenTypeScript,
  commandLine: NativeCommandLine,
  configFileName: string | undefined,
  getCommandLine?: () => NativeCommandLine,
  rootSelector?: DocgenRootSelector
) => Project;

/**
 * `rootOnStories` roots each tsconfig's program on its stories and on the files that change types
 * without an import (see `createDocgenRootSelector`), instead of on every file of the tsconfig.
 */
export function createNativeBackend<Project extends NativeProject>(
  modules: NativeTypeScriptModules,
  ProjectClass: NativeProjectClass<Project>,
  inferredOptions: RawCompilerOptions,
  { rootOnStories = false }: { rootOnStories?: boolean } = {}
): ComponentMetaBackend<Project, NativeCommandLine> {
  const api = new modules.sync.API({ cwd: process.cwd() });
  const typescript = createNativeDocgenTypeScript(modules, api);
  return {
    fileSystem: typescript,
    factory: {
      parseCommandLine: (tsconfig) => {
        const { fileNames, options, projectReferences } = api.parseConfigFile(tsconfig);
        return {
          fileNames: [...fileNames],
          options: options as RawCompilerOptions,
          projectReferences,
        };
      },
      createConfiguredProject: (commandLine, tsconfig, getCommandLine, ownsFile) =>
        new ProjectClass(
          api,
          typescript,
          commandLine,
          tsconfig,
          getCommandLine,
          rootOnStories
            ? createDocgenRootSelector({
                ownsFile,
                readFile: (file) => typescript.sys.readFile(file),
              })
            : undefined
        ),
      createInferredProject: () =>
        new ProjectClass(api, typescript, { fileNames: [], options: inferredOptions }, undefined),
      dispose: () => api.close(),
    },
  };
}
