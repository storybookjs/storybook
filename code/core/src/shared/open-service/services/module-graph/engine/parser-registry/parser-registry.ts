import { extname } from 'pathe';

import { logger } from 'storybook/internal/node-logger';
import { parseWithOxc } from 'storybook/internal/oxc-parser';
import type { ParsedModule } from 'storybook/internal/oxc-parser';

import type {
  ImportEdge,
  ImportParser,
  ImportParserContext,
  ModuleParser,
  ParseFileArgs,
} from './types.ts';

/**
 * Dispatches a file to the correct {@link ImportParser} based on its extension. The
 * registry is constructed from a set of default parsers plus any plugin-supplied
 * parsers (e.g. contributions to the `experimental_importParsers` preset key).
 *
 * Registration is last-wins on collision (plugin extensions override built-in
 * extensions). Lookup is case-insensitive and uses `path.extname` — compound
 * extensions like `.svelte.ts` match only the last segment (`.ts`).
 */
export class ParserRegistry {
  private byExtension = new Map<
    string,
    { parse: ImportParser['parse']; parseModule: (args: ParseFileArgs) => Promise<ParsedModule> }
  >();
  private context: ImportParserContext;

  constructor(opts: {
    defaultParsers: readonly (ImportParser | ModuleParser)[];
    pluginParsers: readonly ImportParser[];
  }) {
    this.context = { parseScriptWithOxc: this.parseScriptWithOxc.bind(this) };
    // Only a built-in parser may return re-exports; a plugin's `parse` always runs.
    for (const p of opts.defaultParsers) {
      this.register(p, 'parseModule' in p ? (args) => p.parseModule(args) : undefined);
    }
    for (const p of opts.pluginParsers) {
      this.register(p);
    }
  }

  private register(
    parser: ImportParser,
    parseModule: (args: ParseFileArgs) => Promise<ParsedModule> = async (args) => ({
      edges: (await parser.parse(args, this.context)) ?? [],
    })
  ): void {
    for (const ext of parser.extensions) {
      const lower = ext.toLowerCase();
      if (this.byExtension.has(lower)) {
        logger.debug(`ParserRegistry: ${lower} parser overridden`);
      }
      this.byExtension.set(lower, { parse: parser.parse, parseModule });
    }
  }

  parserFor(filePath: string): ImportParser['parse'] | undefined {
    return this.byExtension.get(extname(filePath).toLowerCase())?.parse;
  }

  /**
   * Returns `null` when no parser claims the extension — callers interpret this as
   * "opaque leaf, do not walk into". A {@link ModuleParser} also returns the file's
   * re-exports from the same parse; other parsers return edges only.
   */
  async parse(filePath: string, source: string): Promise<ParsedModule | null> {
    const parser = this.byExtension.get(extname(filePath).toLowerCase());
    return parser ? parser.parseModule({ filePath, source }) : null;
  }

  private async parseScriptWithOxc(source: string, virtualFilePath: string): Promise<ImportEdge[]> {
    return parseWithOxc(virtualFilePath, source);
  }
}
