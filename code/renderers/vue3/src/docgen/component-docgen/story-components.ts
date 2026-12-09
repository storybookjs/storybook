import {
  extractDeclaredSubcomponents,
  getComponentIdFromEntry,
  isInNodeModules,
  supportedExtensions,
} from 'storybook/internal/common';
import {
  type CsfFile,
  extractComponentDescription,
  loadCsf,
  unwrapExpression,
} from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import type { DocgenPayload, DocgenProviderInput, StoryComponent } from 'storybook/internal/types';

import {
  type BuildDocgenContext,
  componentNameFromTitle,
  extractVueComponentDocgen,
  readStoryFile,
} from './build-docgen.ts';
import { readComponentDocs } from './component-docs.ts';
import { resolveMetaComponent } from './resolve-component/resolve-component.ts';

const COMPONENT_FILE_EXTENSIONS = ['.vue', ...supportedExtensions];

// A package documents its own components, and a file that is no module, such as a stylesheet,
// declares none.
const isProjectModule = (path: string) =>
  !isInNodeModules(path) && COMPONENT_FILE_EXTENSIONS.some((extension) => path.endsWith(extension));

// The names the meta gives as its component and subcomponents, through a cast if there is one.
function namesOfMeta(csf: CsfFile) {
  const nodes = [
    csf._metaAnnotations.component,
    ...extractDeclaredSubcomponents(csf).map((subcomponent) => subcomponent.node),
  ];
  return new Set(
    nodes.flatMap((node) => {
      const expression = node && unwrapExpression(node);
      return expression?.type === 'Identifier' ? [expression.name] : [];
    })
  );
}

// Answers an input that asks for `storyComponents`: the components among what the story file
// imports, by the name it imports each under, which is the name a template can write. An import
// that is no component is left out, as is one whose props cannot be read, and the others stay.
export async function buildStoryComponentsPayload(
  input: DocgenProviderInput,
  context: BuildDocgenContext
): Promise<DocgenPayload | undefined> {
  const read = await readStoryFile(input, context);
  if (!read) {
    return undefined;
  }
  const { storyFilePath, storyPath, storyFile } = read;
  const { title } = input.entry;
  let csf: CsfFile;
  try {
    csf = loadCsf(storyFile, { makeTitle: () => title, fileName: storyPath }).parse();
  } catch {
    return undefined;
  }

  const ofMeta = namesOfMeta(csf);
  const storyComponents: Record<string, StoryComponent> = {};
  for (const statement of csf.editor.program.body) {
    if (statement.type !== 'ImportDeclaration') {
      continue;
    }
    const isSfc = statement.source.value.endsWith('.vue');
    for (const { type, local } of statement.specifiers) {
      const byMeta = ofMeta.has(local.name);
      // Of the other imports, a `.vue` file is a component under any name. Any other export may be
      // one under a name in PascalCase: the type checker says, and it never sees a helper (`fn`) or
      // a constant (`MAX_ROWS`).
      const mayBeComponent =
        (isSfc && type === 'ImportDefaultSpecifier') || /^[A-Z].*[a-z]/.test(local.name);
      if (!byMeta && !mayBeComponent) {
        continue;
      }
      try {
        const resolved = resolveMetaComponent(csf, storyPath, local);
        if ('reason' in resolved || !(byMeta || isProjectModule(resolved.component.path))) {
          continue;
        }
        const extracted = await extractVueComponentDocgen(context, resolved.component);
        if ('error' in extracted) {
          continue;
        }
        const docs = readComponentDocs(resolved.component);
        storyComponents[local.name] = {
          description: extractComponentDescription(undefined, docs?.description, docs?.tags)
            .description,
          argTypes: extracted.argTypes ?? {},
        };
      } catch (error) {
        logger.debug(
          `The props of ${local.name} in ${storyFilePath} could not be read: ${String(error)}`
        );
      }
    }
  }

  return {
    id: getComponentIdFromEntry(input.entry),
    name: componentNameFromTitle(title),
    path: storyFilePath,
    jsDocTags: {},
    storyComponents,
  };
}
