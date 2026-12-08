import type { ArgsStoryFn } from 'storybook/internal/types';

import { compile } from 'svelte/compiler';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Svelte ships no types for the runtime that its compiler's output calls.
import * as $ from 'svelte/internal/client';

import type { SvelteRenderer } from './types.ts';

const COMPILER_IMPORTS = /^(?:import (?:\* as \$ from )?['"]svelte\/internal\/[\w/-]+['"];\n)+/;
const DEFAULT_EXPORT = /^([\s\S]*\n)export default function (\w+)/;

// A render that draws `markup`: what stands under `<script>` in a Svelte component. The markup can
// read `args`, the story's args, and `names`, what the story's file has at its top.
export function renderMarkup(
  markup: string,
  names: Record<string, unknown>
): ArgsStoryFn<SvelteRenderer> {
  // The script stands after the markup, so the compiler's positions are those of the markup.
  const { js } = compile(`${markup}\n<script lang="ts">let { args } = $props();</script>`, {
    generate: 'client',
    dev: false,
    runes: true,
    css: 'injected',
    discloseVersion: false,
  });
  // The compiled module is run as a function: its `$` has to be the runtime the preview's own
  // components run on, and no module in the browser can import that by name.
  const [, , componentName] = js.code.match(DEFAULT_EXPORT) ?? [];
  const body = js.code.replace(DEFAULT_EXPORT, '$1function $2').replace(COMPILER_IMPORTS, '');
  const known = Object.keys(names).filter((name) => name !== '$');
  // The module stands in a block, so what it declares at its top can have a name of the story file.
  const Markup: SvelteRenderer['component'] = new Function(
    '$',
    ...known,
    `'use strict';\n{\n${body}\nreturn ${componentName};\n}`
  )($, ...known.map((name) => names[name]));

  return (args) => ({ Component: Markup, props: { args } });
}
