import type { RenderFromCode } from 'storybook/internal/types';

/*
! DO NOT change this TypedMarkup import to a relative path: Svelte compiles it with the project's
! components, as it does PreviewRender.
*/
import TypedMarkup from '@storybook/svelte/internal/TypedMarkup.svelte';
import { isMockFunction } from 'storybook/test';
import { compile } from 'svelte/compiler';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore Svelte ships no types for the runtime that its compiler's output calls.
import * as $ from 'svelte/internal/client';

import type { SvelteRenderer } from './types.ts';

// A spy that typed markup gives a prop of a component, `onclick={fn()}`, is named after the prop,
// as the spy of an arg is named after the arg, so the Actions panel logs its calls. A spy with a
// name keeps it. What hangs on the component, such as `Tabs.Panel`, hangs on the wrapper too.
const namingSpies = (component: (...args: unknown[]) => unknown) =>
  Object.assign((anchor: unknown, props: unknown, ...rest: unknown[]) => {
    // A getter, as Svelte writes a prop of reactive code, is not read: it can give another value.
    for (const [prop, { value }] of Object.entries(
      Object.getOwnPropertyDescriptors(props && typeof props === 'object' ? props : {})
    )) {
      if (isMockFunction(value) && value.getMockName() === 'vi.fn()') {
        value.mockName(prop);
      }
    }
    return component(anchor, props, ...rest);
  }, component);

const COMPILER_IMPORTS = /^(?:import (?:\* as \$ from )?['"]svelte\/internal\/[\w/-]+['"];\n)+/;
const DEFAULT_EXPORT = /^([\s\S]*\n)export default function (\w+)/;

// Typed markup is what stands under `<script>` in a Svelte component. It can read `args`, the
// story's args, and the names the story's file hands out.
// The script stands after the markup, so the compiler's positions are those of the markup.
const compileMarkup = (code: string, script: string) =>
  compile(`${code}\n<script lang="ts">${script}\nlet { args } = $props();</script>`, {
    generate: 'client',
    dev: false,
    runes: true,
    css: 'injected',
    discloseVersion: false,
  }).js;

// A script that typed markup cannot have, such as one of Svelte's legacy mode, is left out, as
// markup that reads none of it works. Whether it can is asked of the script alone, once, so an
// error is always that of the markup with the script it is compiled with.
const usableScripts = new Map<string, string>();
const usable = (script: string) => {
  if (!usableScripts.has(script)) {
    let compiled = script;
    try {
      compileMarkup('', script);
    } catch {
      compiled = '';
    }
    usableScripts.set(script, compiled);
  }
  return usableScripts.get(script)!;
};

export const renderFromCode = ((code, { scope: { __instanceScript = '', ...scope }, onError }) => {
  let js;
  try {
    // The markup is compiled with the instance script of its file, so it reads and binds what that
    // declares, and its state starts afresh at each edit.
    js = compileMarkup(code, usable(String(__instanceScript)));
  } catch (error) {
    const { message, start } = error as Error & { start?: { line: number } };
    // A line after the code is in the script that follows it, so the code ended too soon.
    const codeLine = start && Math.min(start.line, code.split('\n').length);
    throw Object.assign(new SyntaxError(message.split('\n')[0]), { codeLine });
  }
  // The compiled module is run as a function: its `$` has to be the runtime the preview's own
  // components run on, and no module in the browser can import that by name.
  const [, , componentName] = js.code.match(DEFAULT_EXPORT) ?? [];
  const body = js.code.replace(DEFAULT_EXPORT, '$1function $2').replace(COMPILER_IMPORTS, '');
  const names = Object.keys(scope).filter((name) => name !== '$');
  // The names the markup writes as a tag: a component's starts with a capital.
  const tags = new Set(code.match(/(?<=<)[A-Z][\w$]*/g));
  // The module stands in a block, so what it declares at its top can have a name of the story file.
  const Markup: SvelteRenderer['component'] = new Function(
    '$',
    ...names,
    `'use strict';\n{\n${body}\nreturn ${componentName};\n}`
  )(
    $,
    ...names.map((name) =>
      tags.has(name) && typeof scope[name] === 'function'
        ? namingSpies(scope[name] as (...args: unknown[]) => unknown)
        : scope[name]
    )
  );

  return (args) => ({
    Component: TypedMarkup as SvelteRenderer['component'],
    props: { Markup, args, onError },
  });
}) satisfies RenderFromCode<SvelteRenderer>;
