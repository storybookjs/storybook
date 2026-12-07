import { isInNodeModules } from 'storybook/internal/common';
import { once } from 'storybook/internal/node-logger';
import {
  ComponentMetaManager,
  type ComponentMetaProjectFactory,
  parseTsconfigCommandLine,
} from 'storybook/internal/component-meta';

import type * as ts from 'typescript';

import type { GeneratorAdapter } from './generator.ts';
import { GeneratorProject } from './generator-project.ts';

export class GeneratorManager extends ComponentMetaManager<GeneratorProject, ts.ParsedCommandLine> {
  constructor(typescript: typeof ts, generator: GeneratorAdapter, tsconfig?: string) {
    if (tsconfig === 'full') {
      once.warn(
        "Web Components docgen treats `typescript.docgenTsconfig: 'full'` as 'auto': its generator analyses every file it is given, for every tag."
      );
    }
    // Not core's root rule (stories, `.d.ts` files, preview file): the generator analyses every file
    // it roots on, so it gets the story's import closure and, unless a path is set, the `.d.ts` files.
    const fromStories = !tsconfig || tsconfig === 'auto' || tsconfig === 'full';
    super(typescript, createGeneratorProjectFactory(typescript, generator, fromStories), {
      docgenTsconfig: tsconfig === 'full' ? 'auto' : tsconfig,
    });
  }
}

function createGeneratorProjectFactory(
  typescript: typeof ts,
  generator: GeneratorAdapter,
  fromStories: boolean
): ComponentMetaProjectFactory<GeneratorProject, ts.ParsedCommandLine> {
  return {
    // A JS story outside a tsconfig's files falls to the inferred project, whose generator run
    // scans the story's folder with `allowJs`; matching it to the tsconfig would hide it instead.
    parseCommandLine: (tsconfig) =>
      parseTsconfigCommandLine<ts.ParsedCommandLine>(typescript, tsconfig),
    // The generator analyses every file it roots on, so a tsconfig path keeps the import closure alone.
    createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
      new GeneratorProject(
        typescript,
        generator,
        commandLine,
        tsconfig,
        getCommandLine,
        fromStories ? isDeclarationFile : () => false
      ),
    createInferredProject: () =>
      new GeneratorProject(
        typescript,
        generator,
        {
          options: {
            allowJs: true,
            target: typescript.ScriptTarget.Latest,
            module: typescript.ModuleKind.ESNext,
            moduleResolution: typescript.ModuleResolutionKind.Bundler,
          },
          fileNames: [],
          errors: [],
        },
        undefined
      ),
  };
}

// The import closure of the story that uses a tag stands in for the story files.
function isDeclarationFile(fileName: string): boolean {
  return /\.d\.[cm]?ts$/.test(fileName) && !isInNodeModules(fileName);
}
