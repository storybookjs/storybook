// `ImportEdge` lives in the oxc-parser sub-package because it is the oxc-parser's
// output type, not a registry-specific concept.
import type { ImportEdge, ParsedModule } from 'storybook/internal/oxc-parser';

export type { ImportEdge };

/** Arguments handed to an {@link ImportParser} when the registry dispatches a file to it. */
export interface ParseFileArgs {
  filePath: string;
  source: string;
}

/**
 * Services passed to every parser. SFC parsers (vue, svelte) extract a `<script>` block
 * and then delegate the actual import-edge extraction to the built-in oxc wrapper via
 * {@link ImportParserContext.parseScriptWithOxc}.
 */
export interface ImportParserContext {
  /** Core's oxc-parser wrapper. SFC plugins call this after extracting <script> content. */
  parseScriptWithOxc(source: string, virtualFilePath: string): Promise<ImportEdge[]>;
}

/**
 * A parser plugin that claims one or more file extensions and knows how to extract import
 * edges from that file type. May be registered with a {@link ParserRegistry} directly or
 * surfaced through the `experimental_importParsers` preset key.
 *
 * Extensions are compared with `path.extname(filePath).toLowerCase()` lookup — compound
 * extensions such as `.svelte.ts` are NOT supported here (only the last segment matches).
 */
export interface ImportParser {
  /**
   * Lowercase, leading dot. Compound extensions like `.svelte.ts` are NOT supported here —
   * `path.extname` returns the last segment only, so `.svelte.ts` matches `.ts`.
   */
  extensions: readonly string[];
  parse(args: ParseFileArgs, ctx: ImportParserContext): Promise<ImportEdge[]>;
}

/**
 * A parser that also returns a file's re-exports from the same parse, so the barrel follower does
 * not parse the file again. The built-in JS/TS parser is one; its `parse` returns the edges of
 * `parseModule`.
 */
export interface ModuleParser extends ImportParser {
  parseModule(args: ParseFileArgs): Promise<ParsedModule>;
}
