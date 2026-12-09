import type { RenderFromCode } from 'storybook/internal/types';

/*
! DO NOT change this TypedMarkup import to a relative path: Svelte compiles it with the project's
! components, as it does PreviewRender.
*/
import TypedMarkup from '@storybook/svelte/internal/TypedMarkup.svelte';
import { compile } from 'svelte/compiler';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Svelte ships no types for the runtime that its compiler's output calls.
import * as $ from 'svelte/internal/client';

import type { SvelteRenderer } from './types.ts';

const COMPILER_IMPORTS = /^(?:import (?:\* as \$ from )?['"]svelte\/internal\/[\w/-]+['"];\n)+/;
const DEFAULT_EXPORT = /^([\s\S]*\n)export default function (\w+)/;

// Typed markup is what stands under `<script>` in a Svelte component. It can read `args`, the
// story's args, and the names the story's file hands out.
export const renderFromCode = ((code, { scope, onError }) => {
  let js;
  try {
    // The script stands after the markup, so the compiler's positions are those of the markup.
    ({ js } = compile(`${code}\n<script lang="ts">let { args } = $props();</script>`, {
      generate: 'client',
      dev: false,
      runes: true,
      css: 'injected',
      discloseVersion: false,
    }));
  } catch (error) {
    const { message, start } = error as Error & { start?: { line: number; column: number } };
    const [summary] = message.split('\n');
    const lines = code.split('\n');
    // A position after the code is in the script that follows it, so the code ended too soon.
    const position =
      start &&
      (start.line <= lines.length
        ? `${start.line}:${start.column}`
        : `${lines.length}:${lines[lines.length - 1].length}`);
    throw new SyntaxError(position ? `${summary} (${position})` : summary);
  }
  // The compiled module is run as a function: its `$` has to be the runtime the preview's own
  // components run on, and no module in the browser can import that by name.
  const [, , componentName] = js.code.match(DEFAULT_EXPORT) ?? [];
  const body = js.code.replace(DEFAULT_EXPORT, '$1function $2').replace(COMPILER_IMPORTS, '');
  const names = Object.keys(scope).filter((name) => name !== '$');
  // The module stands in a block, so what it declares at its top can have a name of the story file.
  let Markup: SvelteRenderer['component'];
  try {
    Markup = new Function('$', ...names, `'use strict';\n{\n${body}\nreturn ${componentName};\n}`)(
      $,
      ...names.map((name) => scope[name])
    );
  } catch (error) {
    // The stub in `entry-preview` has run code already, so this is not the Content Security Policy.
    throw error instanceof EvalError ? new Error(String(error)) : error;
  }

  return (args) => ({
    Component: TypedMarkup as SvelteRenderer['component'],
    props: { Markup, args, onError },
  });
}) satisfies RenderFromCode<SvelteRenderer>;
