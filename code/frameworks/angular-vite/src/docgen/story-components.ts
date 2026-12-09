import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import type { DocgenPayload, DocgenProviderInput, StoryComponent } from 'storybook/internal/types';

import { resolve } from 'node:path';

import type { AngularComponentMetaResult, ParsingLogger } from '@storybook/angular-cm';
import { extractArgTypesFromData } from '@storybook/angular-cm';
import type { AngularComponentMetaSource } from './build-docgen.ts';
import { parseStoryFile, resolveMetaComponent } from './resolve-component.ts';
import { tableArgTypes } from './table-arg-types.ts';

export interface StoryComponentsSource extends AngularComponentMetaSource {
  extractTemplateScope(storyFilePath: string): AngularComponentMetaResult[];
}

export interface BuildStoryComponentsContext {
  manager: StoryComponentsSource;
  logger: ParsingLogger;
  resolvePath?: (importPath: string) => string;
}

// A template binds the inputs and outputs of a component and none of its other members, whatever
// the project shows in its props table.
const toStoryComponent = (
  { entry, json, context }: AngularComponentMetaResult,
  logger: ParsingLogger
): StoryComponent => {
  const argTypes = extractArgTypesFromData(entry, {
    metadataJson: json,
    propsTable: 'api',
    logger,
    context,
  });
  return {
    ...(entry.rawdescription ? { description: entry.rawdescription } : {}),
    argTypes: tableArgTypes(
      Object.fromEntries(
        Object.entries(argTypes).filter(
          ([, argType]) =>
            argType.table?.category === 'inputs' || argType.table?.category === 'outputs'
        )
      ),
      entry
    ),
  };
};

// The answer to an input that asks for `storyComponents`: every component and directive the
// templates of a story file can name, by its selector, with its inputs and outputs.
//
// Storybook compiles a story's template in a component that imports the meta's component and what
// the `moduleMetadata` of the meta and of the story imports and declares. The answer is for the
// file, so it holds what any of its stories imports. A class without a selector cannot be named, and
// one whose inputs cannot be read is left out, so that the others keep their answer.
export const buildStoryComponentsPayload = (
  { entry }: DocgenProviderInput,
  { manager, logger, resolvePath }: BuildStoryComponentsContext
): DocgenPayload | undefined => {
  const storyImportPath = getStoryImportPathFromEntry(entry);
  if (!storyImportPath) {
    return undefined;
  }
  const storyFilePath = resolvePath?.(storyImportPath) ?? resolve(process.cwd(), storyImportPath);
  const csf = parseStoryFile(storyFilePath, entry.title);
  if (!csf) {
    return undefined;
  }

  const attempt = <T>(what: string, run: () => T): T | undefined => {
    try {
      return run();
    } catch (error) {
      logger.debug(`${what} of ${storyFilePath} could not be read: ${error}`);
      return undefined;
    }
  };

  const storyComponents: Record<string, StoryComponent> = {};
  // Each extraction is converted before the next one starts: an extraction can replace the program
  // of the one before it, and its type checker with it.
  const add = (extract: () => (AngularComponentMetaResult | undefined)[]) => {
    for (const meta of attempt('The components', extract) ?? []) {
      const selector = meta?.entry.selector;
      if (!meta || !selector || selector in storyComponents) {
        continue;
      }
      const storyComponent = attempt(`The inputs of ${meta.entry.name}`, () =>
        toStoryComponent(meta, logger)
      );
      if (storyComponent) {
        storyComponents[selector] = storyComponent;
      }
    }
  };

  // The meta's component is resolved as docgen resolves it, so both document the same class.
  const metaComponent = resolveMetaComponent(csf, storyFilePath);
  if ('component' in metaComponent) {
    const { path } = metaComponent.component;
    add(() => (path ? [manager.extractComponentMeta(path, metaComponent.component)] : []));
  }
  // The analyzer finds module metadata by that name, so a file that never writes it has none and
  // is not given to the type checker.
  if (csf._code.includes('moduleMetadata')) {
    add(() => manager.extractTemplateScope(storyFilePath));
  }

  return {
    id: getComponentIdFromEntry(entry),
    name: entry.title.split('/').at(-1)!,
    path: storyImportPath,
    jsDocTags: {},
    storyComponents,
  };
};
