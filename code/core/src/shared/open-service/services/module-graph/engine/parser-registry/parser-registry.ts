import { extname } from 'pathe';

import { logger } from 'storybook/internal/node-logger';
import { parseModuleWithOxc, parseWithOxc } from 'storybook/internal/oxc-parser';
import type { ParsedModule } from 'storybook/internal/oxc-parser';

import { oxcImportParser } from './builtins.ts';
import type { ImportEdge, ImportParser, ImportParserContext } from './types.ts';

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
  private byExtension = new Map<string, ImportParser['parse']>();
  private context: ImportParserContext;

  constructor(opts: {
    defaultParsers: readonly ImportParser[];
    pluginParsers: readonly ImportParser[];
  }) {
    this.context = { parseScriptWithOxc: this.parseScriptWithOxc.bind(this) };
    for (const p of opts.defaultParsers) {
      this.register(p);
    }
    for (const p of opts.pluginParsers) {
      this.register(p);
    }
  }

  private register(plugin: ImportParser): void {
    for (const ext of plugin.extensions) {
      const lower = ext.toLowerCase();
      if (this.byExtension.has(lower)) {
        logger.debug(`ParserRegistry: ${lower} parser overridden`);
      }
      this.byExtension.set(lower, plugin.parse);
    }
  }

  parserFor(filePath: string): ImportParser['parse'] | undefined {
    return this.byExtension.get(extname(filePath).toLowerCase());
  }

  /**
   * Returns `null` when no parser claims the extension — callers interpret this as
   * "opaque leaf, do not walk into". The built-in oxc parser also returns the file's
   * re-exports from the same parse; other parsers return edges only.
   */
  async parse(filePath: string, source: string): Promise<ParsedModule | null> {
    const fn = this.parserFor(filePath);
    if (!fn) {
      return null;
    }
    if (fn === oxcImportParser.parse) {
      return parseModuleWithOxc(filePath, source);
    }
    return { edges: (await fn({ filePath, source }, this.context)) ?? [] };
  }

  private async parseScriptWithOxc(source: string, virtualFilePath: string): Promise<ImportEdge[]> {
    return parseWithOxc(virtualFilePath, source);
  }
}
