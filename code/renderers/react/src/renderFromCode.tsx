import type { FC, ReactNode } from 'react';
import React, { Component } from 'react';

import type { ArgsStoryFn, RenderFromCode } from 'storybook/internal/types';

import { applyHooks } from 'storybook/preview-api';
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
    const { message, loc } = error as Error & { loc?: { line: number; column: number } };
    const lines = code.split('\n');
    // A position after the code is in the parenthesis that closes it, so the code ended too soon.
    const position =
      loc && loc.line - 1 <= lines.length
        ? `${loc.line - 1}:${loc.column}`
        : `${lines.length}:${lines[lines.length - 1].length + 1}`;
    throw new SyntaxError(message.replace(/ \(\d+:\d+\)$/, ` (${position})`));
  }

  const names = Object.keys(scope);
  let value: unknown;
  try {
    value = new Function('__react', ...names, `'use strict';\nreturn ${compiled}`)(
      React,
      ...names.map((name) => scope[name])
    );
  } catch (error) {
    // The stub in `entry-preview` has run code already, so this is not the Content Security Policy.
    throw error instanceof EvalError ? new Error(String(error)) : error;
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
