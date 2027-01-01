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
    showException: (err: Error) => void;
  }>
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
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

// Shared, because docs pages can each have their own renderer for the same element.
let nextTreeKey = 0;

export class DocsRenderer<TRenderer extends Renderer> {
  public render: DocsRenderFunction<TRenderer>;

  public unmount: (element: HTMLElement) => void;

  // A new key remounts the docs page and every inline story on it.
  private treeKey?: number;

  // Every re-render of a docs page passes the same context instance.
  private mountedContext?: DocsContextProps<TRenderer>;

  constructor() {
    this.render = async (
      context: DocsContextProps<TRenderer>,
      docsParameter: Parameters,
      element: HTMLElement
    ): Promise<void> => {
      if (this.mountedContext !== context) {
        this.mountedContext = context;
        this.treeKey = nextTreeKey++;
      }
      const key = this.treeKey;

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
                showException={(err) => {
                  // Render a new boundary next time, so it can recover from the error.
                  this.treeKey = nextTreeKey++;
                  reject(err);
                }}
                key={key}
              >
                <MDXProvider components={components}>
                  <TDocs context={context} docsParameter={docsParameter} />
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
    };
  }
}
