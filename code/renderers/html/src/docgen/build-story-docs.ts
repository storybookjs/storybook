import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  type CodeLanguageName,
  getComponentIdFromEntry,
  getStoryImportPathFromEntry,
  withFormattedCode,
} from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf';
import {
  type CsfFile,
  type StoryArgsResolver,
  type TemplateRead,
  authoredSource,
  createStoryArgsResolver,
  createStoryReferenceResolver,
  extractStoryJSDocInfo,
  loadCsf,
  oneLineTextOf,
  renderSnippet,
  resolveEffectiveRender,
  unresolvedWarning,
} from 'storybook/internal/csf-tools';
import type {
  PrintedStoryDoc,
  StoryDocsPayload,
  StoryDocsProviderInput,
} from 'storybook/internal/types';

import { printText } from '../snippet-holes.ts';

const openStoryReferences = createStoryReferenceResolver();

// The stories of a story file, each with the code its render draws it with: the code the file
// authors for it, else its render's own code with the args it reads filled in. A render that only
// returns a template literal is shown as the html it draws.
export async function buildStoryDocsPayload(
  input: StoryDocsProviderInput,
  resolvePath = (importPath: string) => resolve(process.cwd(), importPath)
): Promise<StoryDocsPayload<PrintedStoryDoc> | undefined> {
  const storyImportPath = getStoryImportPathFromEntry(input.entry);
  if (!storyImportPath) {
    return undefined;
  }
  const storyFilePath = resolvePath(storyImportPath);
  const csf = loadCsf(readFileSync(storyFilePath, 'utf8'), {
    makeTitle: () => input.entry.title,
    fileName: storyFilePath,
  }).parse();
  const resolver = createStoryArgsResolver(csf, {
    filePath: storyFilePath,
    resolveModule: openStoryReferences().resolveModule,
  });

  const stories = await Promise.all(
    Object.entries(csf._stories).map(async ([exportName, story]) => {
      const { description, summary } = extractStoryJSDocInfo(
        csf._storyStatements[exportName],
        csf.editor
      );
      const doc: PrintedStoryDoc = {
        id: story.id,
        name: story.name ?? storyNameFromExport(exportName),
        ...(description && { description }),
        ...(summary !== undefined && { summary }),
      };
      try {
        const { language, ...code } = storyCode(csf, exportName, resolver);
        const printed = { ...doc, ...code };
        return [
          story.id,
          language ? await withFormattedCode(printed, storyFilePath, language) : printed,
        ] as const;
      } catch (e) {
        const error = e instanceof Error ? e : new Error(String(e));
        return [story.id, { ...doc, error: { name: error.name, message: error.message } }] as const;
      }
    })
  );

  return {
    id: getComponentIdFromEntry(input.entry),
    name: input.entry.title.slice(input.entry.title.lastIndexOf('/') + 1),
    path: storyImportPath,
    stories: Object.fromEntries(stories),
  };
}

const storyCode = (
  csf: CsfFile,
  exportName: string,
  resolver: StoryArgsResolver
): Pick<PrintedStoryDoc, 'snippet' | 'template' | 'markupRange' | 'warning'> & {
  language?: CodeLanguageName;
} => {
  const resolved = resolver.resolve(exportName);
  const authored = authoredSource(resolved, resolver.ctx);
  if (authored.kind === 'code') {
    return { snippet: authored.code };
  }
  if (authored.kind === 'disabled') {
    return {};
  }
  const authoredWarning =
    authored.kind === 'unresolvable' ? `${unresolvedWarning([authored.source])}\n` : '';
  const render = resolveEffectiveRender(csf, exportName, resolver.ctx);
  if (render.kind !== 'resolved' || !render.node.body) {
    return {
      warning: `${authoredWarning}${
        render.kind === 'unresolved'
          ? 'No static snippet: the story file does not define its render function.'
          : 'No static snippet: the story has no render function of its own.'
      }`,
    };
  }
  // The html of a render that returns a template literal that starts with a tag, where each `${}`
  // is an arg it reads, which prints as the text it is; else the render's code.
  const literal = render.node.body.type === 'TemplateLiteral';
  const markup = literal && renderSnippet(render.node, exportName, resolved.args, asText);
  if (markup && markup.markupRange?.templateLiteral) {
    return { ...markup, language: 'html' };
  }
  const code = renderSnippet(render.node, exportName, resolved.args);
  return code
    ? { ...code, language: 'tsx' }
    : { warning: `${authoredWarning}${unresolvedWarning([oneLineTextOf(render.node)])}` };
};

// An arg that is all a `${}` of a plain template literal holds, as the text the literal makes of it,
// written as the literal holds it.
const asText: TemplateRead<{ kind: 'text' }> = ({ tag, value }) => {
  const text =
    tag === undefined && value.kind !== 'function' && value.kind !== 'unresolved'
      ? printText(value.kind === 'value' ? value.value : undefined)
      : undefined;
  return text === undefined
    ? undefined
    : { place: { kind: 'text' }, text: text.replace(/\\|`|\$\{/g, '\\$&') };
};
