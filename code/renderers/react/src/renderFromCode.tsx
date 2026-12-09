import type { FC, ReactNode } from 'react';
import React, { Component } from 'react';

import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import { applyHooks } from 'storybook/preview-api';
import { isMockFunction } from 'storybook/test';
import { transform } from 'sucrase';

import type { ReactRenderer, StoryContext } from './types.ts';

// One component between the boundary and typed JSX: what React throws for the JSX itself, such as
// for an element without a type, is then thrown below the boundary.
const TypedJsx = ({ children }: { children: ReactNode }) => children;

type TypedCodeProps = { edit: number; onError: (error: unknown) => void; children: ReactNode };
type TypedCodeState = { edit?: number; threw: boolean };

class TypedCode extends Component<TypedCodeProps, TypedCodeState> {
  state: TypedCodeState = { threw: false };

  private drawn?: { edit: number; children: ReactNode };

  private drawnBefore?: ReactNode;

  static getDerivedStateFromProps({ edit }: TypedCodeProps, state: TypedCodeState) {
    return edit === state.edit ? null : { edit, threw: false };
  }

  static getDerivedStateFromError() {
    return { threw: true };
  }

  componentDidMount() {
    this.keepDrawn();
  }

  componentDidUpdate() {
    this.keepDrawn();
  }

  componentDidCatch(error: unknown) {
    const { onError } = this.props;
    onError(error);
  }

  private keepDrawn() {
    const { edit, children } = this.props;
    const { threw } = this.state;
    if (!threw) {
      if (this.drawn && this.drawn.edit !== edit) {
        this.drawnBefore = this.drawn.children;
      }
      this.drawn = { edit, children };
    }
  }

  // Until the preview draws the story by the render it had before, an edit that threw shows what
  // the edit before it drew: its own tree is drawn already when one of its effects throws.
  render() {
    const { edit, children } = this.props;
    const { threw } = this.state;
    if (!threw) {
      return children;
    }
    return this.drawn && this.drawn.edit !== edit ? this.drawn.children : this.drawnBefore;
  }
}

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

let edits = 0;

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
  // The stub in `entry-preview` has run code already, so an `EvalError` is not the Content Security
  // Policy. A `SyntaxError` the code throws as it runs is no reason it does not compile.
  const thrown = (error: unknown) =>
    error instanceof EvalError || error instanceof SyntaxError ? new Error(String(error)) : error;
  let run: (...values: unknown[]) => unknown;
  try {
    run = new Function('__react', ...names, `'use strict';\nreturn ${compiled}`) as typeof run;
  } catch (error) {
    throw error instanceof EvalError ? thrown(error) : error;
  }
  let value: unknown;
  try {
    value = run(typedReact, ...names.map((name) => scope[name]));
  } catch (error) {
    throw thrown(error);
  }

  const edit = ++edits;
  // A typed function is a component of its own, as the story function is: its hooks, React's and
  // Storybook's, are not those of the render it replaces. Anything else is what the story draws,
  // and React keeps the state of what stays the same between two edits.
  const Typed =
    typeof value === 'function' &&
    (applyHooks<ReactRenderer>((storyFn) => storyFn)(
      (context) => (value as ArgsStoryFn<ReactRenderer>)(context.args, context),
      []
    ) as FC<StoryContext>);
  const render: ArgsStoryFn<ReactRenderer> = (_, context) => (
    <TypedCode edit={edit} onError={onError}>
      {Typed ? <Typed {...context} /> : <TypedJsx>{value as ReactNode}</TypedJsx>}
    </TypedCode>
  );
  return render;
};
