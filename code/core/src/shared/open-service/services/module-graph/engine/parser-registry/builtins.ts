import { parseModuleWithOxc } from 'storybook/internal/oxc-parser';

import { jsTsSourceExtensions } from '../../../../../constants/extensions.ts';
import { mdxParse } from './mdx-parse.ts';
import type { ModuleParser } from './types.ts';

/**
 * Default parser for JavaScript/TypeScript source. Uses `oxc-parser` under the hood. Also claims
 * the TypeScript module variants `.mts` and `.cts`, which `jsTsSourceExtensions` (shared with
 * docgen) does not list.
 */
export const oxcImportParser: ModuleParser = {
  extensions: [...jsTsSourceExtensions, '.mts', '.cts'],
  parseModule({ filePath, source }) {
    return parseModuleWithOxc(filePath, source);
  },
  async parse(args) {
    return (await oxcImportParser.parseModule(args)).edges;
  },
};

/** Default parser for MDX files. Uses a regex fallback (oxc-parser cannot parse MDX). */
export const mdxImportParser: ModuleParser = {
  extensions: ['.mdx'],
  async parseModule({ source }) {
    return { edges: await mdxParse(source), barrel: null };
  },
  async parse(args) {
    return (await mdxImportParser.parseModule(args)).edges;
  },
};

/**
 * Built-in parsers shipped with core change-detection. These cover the extensions the
 * previous {@link ImportExtractor} handled directly; additional extensions (e.g. `.vue`,
 * `.svelte`) are contributed by framework/renderer plugins via the
 * `experimental_importParsers` preset key.
 */
export const builtinImportParsers: readonly ModuleParser[] = [oxcImportParser, mdxImportParser];
