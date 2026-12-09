// The Svelte source is parsed as well, because the compiled JS has no HTML comments and Rollup's
// `this.parse()` drops `leadingComments`.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { storyImportPath } from 'storybook/internal/common';
import { moduleScopeRegistration } from 'storybook/internal/csf-tools';

import MagicString from 'magic-string';
import { preprocess as preprocessSvelte, type PreprocessorGroup } from 'svelte/compiler';

import { transformStoriesCode } from './post-transform/index.ts';
import { getSvelteAST, span } from '../parser/ast.ts';
import { extractCompiledASTNodes } from '../parser/extract/compiled/nodes.ts';
import { extractSvelteASTNodes } from '../parser/extract/svelte/nodes.ts';
import { SVELTE_CSF_RUNTIME_STORIES_IMPORT_SOURCE } from '../constants.ts';

// The bare specifier that transformed stories files import the runtime from
export { SVELTE_CSF_RUNTIME_STORIES_IMPORT_SOURCE };

// Users don't depend on @storybook/svelte directly, so a strict package manager like pnpm can't
// resolve the runtime import from their stories files. Bundlers resolve it to this file instead.
export const svelteCsfRuntimeStoriesPath = fileURLToPath(
  import.meta.resolve(SVELTE_CSF_RUNTIME_STORIES_IMPORT_SOURCE)
);

interface TransformSvelteCsfParams {
  filename: string;
  // The stories file compiled to JS by the Svelte compiler
  compiledCode: string;
  // The ESTree AST of `compiledCode`
  compiledAST: Parameters<typeof extractCompiledASTNodes>[0]['ast'];
  // The user's Svelte preprocessors, for example from svelte.config.js
  preprocess?: PreprocessorGroup | PreprocessorGroup[];
}

// Turn the compiled JS of a `*.stories.svelte` file into a CSF module with one export per story
export async function transformSvelteCsf(params: TransformSvelteCsfParams) {
  const { filename, compiledCode, compiledAST, preprocess } = params;
  const magicCompiledCode = new MagicString(compiledCode);
  let rawCode = fs.readFileSync(filename).toString();

  if (preprocess) {
    rawCode = (await preprocessSvelte(rawCode, preprocess, { filename })).code;
  }

  const svelteAST = getSvelteAST({ code: rawCode, filename });
  const svelteASTNodes = await extractSvelteASTNodes({ ast: svelteAST, filename });
  const compiledASTNodes = await extractCompiledASTNodes({ ast: compiledAST, filename });

  await transformStoriesCode({
    code: magicCompiledCode,
    nodes: {
      svelte: svelteASTNodes,
      compiled: compiledASTNodes,
    },
    filename,
    originalCode: rawCode,
  });

  // A compiled component has the imports of both scripts and what the module script declares at
  // its top. What the instance script declares belongs to the component, so typed markup is given
  // the rest of the instance script itself, as `__instanceScript`, to compile as its own.
  const source = (node: object) => {
    const { start, end } = span(node);
    return rawCode.slice(start, end);
  };
  const { instance } = svelteAST;
  const imports = instance?.content.body.filter(({ type }) => type === 'ImportDeclaration') ?? [];
  const authored = [...(svelteAST.module ? [svelteAST.module.content] : []), ...imports].map(
    source
  );
  // Cut from the script's text, as a statement of the AST without TypeScript can have no positions.
  let script = '';
  if (instance) {
    const text = new MagicString(rawCode);
    imports.forEach((node) => text.remove(span(node).start, span(node).end));
    script = text.slice(span(instance.content).start, span(instance.content).end).trim();
  }
  if (script) {
    const declaration = `const __instanceScript = ${JSON.stringify(script)};`;
    magicCompiledCode.append(`\n${declaration}`);
    authored.push(declaration);
  }
  // The story index knows the file by its path from where Storybook runs, as the builders do: Vite
  // knows it by its real path, so the folder it runs from is taken as real too.
  const moduleScope = moduleScopeRegistration(
    magicCompiledCode.toString(),
    authored.join('\n'),
    storyImportPath(fs.realpathSync.native(process.cwd()), filename),
    `${filename}.ts`
  );
  if (moduleScope) {
    magicCompiledCode.append(`\n${moduleScope}`);
  }

  return {
    code: magicCompiledCode.toString(),
    map: magicCompiledCode.generateMap({ hires: true, source: filename }).toString(),
  };
}
