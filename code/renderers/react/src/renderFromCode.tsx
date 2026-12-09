import type { ReactNode } from 'react';
import React from 'react';

import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import { isMockFunction } from 'storybook/test';
import { transform } from 'sucrase';

import { typedRenders } from './renderToCanvas.tsx';
import type { ReactRenderer } from './types.ts';

// A spy that typed code gives a prop, `onClick={fn()}`, is named after the prop, as the spy of an
// arg is named after the arg, so the Actions panel logs its calls. A spy with a name keeps it.
const createElement = (
  type: Parameters<typeof React.createElement>[0],
  props: Record<string, unknown> | null,
  ...children: ReactNode[]
) => {
  for (const [prop, value] of Object.entries(props ?? {})) {
    if (isMockFunction(value) && value.getMockName() === 'vi.fn()') {
      value.mockName(prop);
    }
  }
  return React.createElement(type, props, ...children);
};
const typedReact = { createElement, Fragment: React.Fragment };

export const renderFromCode: RenderFromCode<ReactRenderer> = (code, { scope, onError }) => {
  let compiled;
  try {
    // The code is on lines of its own: it may end in a comment, and its columns stay its own.
    ({ code: compiled } = transform(`(\n${code}\n)`, {
      transforms: ['typescript', 'jsx'],
      // Sucrase writes `??` and `?.` with helper functions, which it puts before the expression.
      disableESTransforms: true,
      jsxPragma: '__react.createElement',
      jsxFragmentPragma: '__react.Fragment',
      production: true,
    }));
  } catch (error) {
    throw new SyntaxError((error as Error).message);
  }

  const names = Object.keys(scope);
  const run = new Function('__react', ...names, `'use strict';\nreturn ${compiled}`);
  let value: unknown;
  try {
    value = run(typedReact, ...names.map((name) => scope[name]));
  } catch (error) {
    // A `SyntaxError` the code throws as it runs is no reason it does not compile.
    throw error instanceof SyntaxError ? new Error(String(error)) : error;
  }

  // A typed function is called as the story's own render is, by the story function, whose hooks
  // it calls: React keeps their state where it calls the same ones. Anything else is what the
  // story draws.
  const render: ArgsStoryFn<ReactRenderer> =
    typeof value === 'function'
      ? (args, context) => (value as ArgsStoryFn<ReactRenderer>)(args, context)
      : () => value as ReactRenderer['storyResult'];
  typedRenders.set(render, onError);
  return render;
};
