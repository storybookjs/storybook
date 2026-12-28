import type { PropsWithChildren } from 'react';
import React, { Component } from 'react';

import type {
  DocsContextProps,
  DocsRenderFunction,
  Parameters,
  Renderer,
} from 'storybook/internal/types';

import { renderElement, unmountElement } from '../../../renderers/react/src/react-dom-client.tsx';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore (these types only work once the package is compiled)
import { AnchorMdx, CodeOrSourceMdx, Docs, HeadersMdx } from '@storybook/addon-docs/blocks';

// TS doesn't like that we export a component with types that it doesn't know about (TS4203)
export const defaultComponents: Record<string, any> = {
  code: CodeOrSourceMdx,
  a: AnchorMdx,
  ...HeadersMdx,
};

class ErrorBoundary extends Component<
  PropsWithChildren<{
    resetKey: number;
    showException: (err: Error) => void;
  }>
> {
  state = { hasError: false, seenResetKey: 0 };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: { resetKey: number },
    state: { hasError: boolean; seenResetKey: number }
  ) {
    // Recover after an error without remounting the boundary, which would remount inline stories.
    if (props.resetKey !== state.seenResetKey) {
      return { hasError: false, seenResetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(err: Error) {
    const { showException } = this.props;
    showException(err);
  }

  render() {
    const { hasError } = this.state;
    const { children } = this.props;

    return hasError ? null : <>{children}</>;
  }
}

export class DocsRenderer<TRenderer extends Renderer> {
  public render: DocsRenderFunction<TRenderer>;

  public unmount: (element: HTMLElement) => void;

  // Bumped after a docs render error so the next render can clear `hasError` (#37105).
  private resetKey = 0;

  // Remounts the docs page when another DocsContext takes over. Globals re-renders reuse the
  // same context instance, so the page stays mounted and inline stories keep their state.
  private pageKey = 0;

  private renderedContext?: DocsContextProps<TRenderer>;

  constructor() {
    this.render = async (
      context: DocsContextProps<TRenderer>,
      docsParameter: Parameters,
      element: HTMLElement
    ): Promise<void> => {
      if (this.renderedContext !== context) {
        this.renderedContext = context;
        this.pageKey += 1;
      }

      const components = {
        ...defaultComponents,
        ...docsParameter?.components,
      };

      const TDocs = Docs as typeof Docs<TRenderer>;

      return new Promise((resolve, reject) => {
        import('@mdx-js/react')
          .then(({ MDXProvider }) =>
            renderElement(
              <ErrorBoundary
                resetKey={this.resetKey}
                showException={(err) => {
                  this.resetKey += 1;
                  reject(err);
                }}
              >
                <MDXProvider components={components}>
                  <TDocs key={this.pageKey} context={context} docsParameter={docsParameter} />
                </MDXProvider>
              </ErrorBoundary>,
              element
            )
          )
          .then(() => resolve());
      });
    };

    this.unmount = (element: HTMLElement) => {
      unmountElement(element);
      this.renderedContext = undefined;
    };
  }
}
