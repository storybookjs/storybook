import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Prettier interface definition
// Note: We want to avoid importing prettier directly to prevent bundling its type import
// because prettier is an optional peer dependency and might not be available
interface Prettier {
  resolveConfig: (filePath: string, options?: { editorconfig?: boolean }) => Promise<any>;
  format: (content: string, options?: any) => Promise<string> | string;
  check: (content: string, options?: any) => Promise<boolean>;
  clearConfigCache: () => Promise<void>;
  formatWithCursor: (
    content: string,
    options?: any
  ) => Promise<{ formatted: string; cursorOffset: number }>;
  getFileInfo: (
    filePath: string,
    options?: any
  ) => Promise<{ ignored: boolean; inferredParser: string | null }>;
  getSupportInfo: () => Promise<{ languages: any[]; options: any[] }>;
  resolveConfigFile: (filePath?: string) => Promise<string | null>;
  version: string;
  AstPath: any;
  doc: any;
  util: any;
}

export async function getPrettier(): Promise<Prettier> {
  try {
    return await import('prettier');
  } catch {
    return {
      AstPath: class {} as any,
      doc: {} as any,
      util: {} as any,
      version: '0.0.0-fallback',
      resolveConfig: async () => null,
      format: (content: string) => Promise.resolve(content),
      check: () => Promise.resolve(false),
      clearConfigCache: () => Promise.resolve(undefined),
      formatWithCursor: () => Promise.resolve({ formatted: '', cursorOffset: 0 }),
      getFileInfo: async () => ({ ignored: false, inferredParser: null }),
      getSupportInfo: () => Promise.resolve({ languages: [], options: [] }),
      resolveConfigFile: async () => null,
    };
  }
}

/** The Prettier the project of `filePath` installed, if any. */
async function getProjectPrettier(filePath: string): Promise<Prettier | undefined> {
  try {
    const prettierPath = createRequire(resolve(filePath)).resolve('prettier');
    const module = await import(pathToFileURL(prettierPath).href);
    // Node exposes a CommonJS Prettier, such as prettier@3's index.cjs, only as the default export.
    return 'resolveConfig' in module ? module : module.default;
  } catch {
    return undefined;
  }
}

/**
 * Format the content of a file using prettier. If prettier is not available in the user's project,
 * it will fallback to use editorconfig settings if available and formats the file by a
 * prettier-fallback.
 */
export async function formatFileContent(filePath: string, content: string): Promise<string> {
  try {
    // The Prettier next to the file first: a CLI run through npx has none of its own.
    const prettier = (await getProjectPrettier(filePath)) ?? (await getPrettier());
    const { resolveConfig, format } = prettier;
    const config = await resolveConfig(filePath);

    if (!config || Object.keys(config).length === 0) {
      return await formatWithEditorConfig(prettier, filePath, content);
    }

    const result = await format(content, {
      ...(config as any),
      filepath: filePath,
    });

    return result;
  } catch (error) {
    return content;
  }
}

async function formatWithEditorConfig(
  { resolveConfig, format }: Prettier,
  filePath: string,
  content: string
): Promise<string> {
  const config = await resolveConfig(filePath, { editorconfig: true });

  if (!config || Object.keys(config).length === 0) {
    return content;
  }

  return format(content, {
    ...(config as any),
    filepath: filePath,
  });
}

/**
 * The languages a story's code is written in, as {@link formatCode} writes them: `tsx` for one
 * JavaScript or TypeScript expression or declaration with JSX, and the templates of Angular and
 * Vue, html, and Svelte markup, which needs the project's `prettier-plugin-svelte`.
 */
export type CodeLanguageName = 'tsx' | 'angular' | 'vue' | 'html' | 'svelte';

// The parser of each language, the Prettier plugin it needs beyond Prettier's own, and the
// extension of its files, whose overrides in the project's config apply to it in place of those of
// the story file's own extension.
const PARSERS: Record<CodeLanguageName, { parser: string; plugin?: string; extension?: string }> = {
  tsx: { parser: 'babel-ts' },
  angular: { parser: 'angular', extension: '.html' },
  vue: { parser: 'vue', extension: '.vue' },
  html: { parser: 'html', extension: '.html' },
  svelte: { parser: 'svelte', plugin: 'prettier-plugin-svelte', extension: '.svelte' },
};

// The plugin as the project installed it, next to `filePath`.
function resolvePlugin(filePath: string, name: string) {
  try {
    return createRequire(resolve(filePath)).resolve(name);
  } catch {
    return undefined;
  }
}

// Code in `language`, as the Prettier of the project of `filePath` writes it `printWidth` columns
// wide, with the project's Prettier config or its EditorConfig. `undefined` where the project has no
// Prettier, or not the plugin of the language, or Prettier cannot read the code.
export async function formatCode(
  filePath: string,
  code: string,
  printWidth: number,
  language: CodeLanguageName = 'tsx'
): Promise<string | undefined> {
  try {
    const prettier = await getProjectPrettier(filePath);
    if (!prettier) {
      return undefined;
    }
    const { parser, plugin, extension } = PARSERS[language];
    const configPath = extension ? filePath.replace(/(\.[^./\\]+)?$/, extension) : filePath;
    const config = await prettier.resolveConfig(configPath, { editorconfig: true });
    const plugins: unknown[] = config?.plugins ?? [];
    const installed = plugin && resolvePlugin(filePath, plugin);
    // A config that gives the plugin by its path, or as the plugin itself, has it in place.
    const given = plugins.some(
      (named) => named === installed || parser in ((named as { parsers?: object })?.parsers ?? {})
    );
    const options = {
      ...config,
      parser,
      printWidth,
      // Shown in the browser, which reads lines by `\n`, as code by itself.
      endOfLine: 'lf',
      // An object or array an Angular template writes over more lines ends with a comma only where
      // the template has one: one in a render's template literal, which Prettier formats nowhere.
      ...(parser === 'angular' && !/,\s*[}\]]/.test(code) && { trailingComma: 'none' }),
      insertPragma: false,
      // The plugin as the project installed it, whether its config names it or not, in its place:
      // of the plugins that read a language, Prettier takes the last.
      ...(installed &&
        !given && {
          plugins: plugins.includes(plugin)
            ? plugins.map((named) => (named === plugin ? installed : named))
            : [...plugins, installed],
        }),
    };
    if (language === 'vue') {
      return await formatVueTemplate(prettier, code, options);
    }
    const written = (await prettier.format(code, options)).trim();
    // An expression is written as a statement: with a semicolon after it, or before it.
    return language === 'tsx' ? written.replace(/^;/, '').replace(/;$/, '') : written;
  } catch {
    return undefined;
  }
}

// What stands inside a Vue `<template>`, which Prettier reads only as a block of a component: it is
// written in one, one indent wider, and taken out of it again. Not code whose lines Prettier keeps
// as they are: in a `<pre>` or a `<textarea>`, in the value of a plain attribute of more than one
// line, or in a template string of more than one line. Taking the indent out would change them.
async function formatVueTemplate(
  prettier: Prettier,
  code: string,
  options: { printWidth: number; useTabs?: boolean; tabWidth?: number }
) {
  // A bound attribute (`:name`, `@name`, `v-name`) holds an expression, which Prettier writes anew.
  const plainValues = code.matchAll(/(?<=\s)(?!v-)[\w-]+\s*=\s*("[^"]*"|'[^']*')/g);
  const expressions = code.matchAll(/=\s*("[^"]*"|'[^']*')|\{\{[\s\S]*?\}\}/g);
  const keepsLines =
    /<(pre|textarea)[\s/>]/i.test(code) ||
    [...plainValues].some(([, value]) => value.includes('\n')) ||
    [...expressions].some(([text]) => /`[^`]*\n/.test(text));
  if (keepsLines) {
    return undefined;
  }
  const tabWidth = options.tabWidth ?? 2;
  const indent = options.useTabs ? '\t' : ' '.repeat(tabWidth);
  const written = await prettier.format(`<template>\n${code}\n</template>\n`, {
    ...options,
    printWidth: options.printWidth + tabWidth,
  });
  const lines = written.trim().split('\n');
  if (lines[0] !== '<template>' || lines.at(-1) !== '</template>') {
    return undefined;
  }
  return lines
    .slice(1, -1)
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
    .join('\n');
}

/**
 * Format an edit of an existing file the way the project formats it: with the Prettier the project
 * installed and its Prettier config. Without such a config the content is returned as is, since
 * Prettier's defaults would restyle the whole file.
 */
export async function formatExistingFile(filePath: string, content: string): Promise<string> {
  try {
    const prettier = await getProjectPrettier(filePath);
    if (!prettier) {
      return content;
    }
    const config = await prettier.resolveConfig(filePath);
    return config ? await prettier.format(content, { ...config, filepath: filePath }) : content;
  } catch {
    return content;
  }
}
