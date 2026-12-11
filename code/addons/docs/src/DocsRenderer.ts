import type { DocsRenderFunction, Renderer } from 'storybook/internal/types';

let implementation: typeof import('./renderDocs.tsx') | undefined;

/** Renders docs pages with React. The docs blocks load on the first render. */
export class DocsRenderer<TRenderer extends Renderer> {
  public render: DocsRenderFunction<TRenderer>;

  public unmount: (element: HTMLElement) => void;

  constructor() {
    this.render = async (context, docsParameter, element) => {
      implementation ??= await import('./renderDocs.tsx');
      return implementation.renderDocs(context, docsParameter, element);
    };

    // Nothing is mounted until a render has loaded the implementation.
    this.unmount = (element) => {
      implementation?.unmountDocs(element);
    };
  }
}
