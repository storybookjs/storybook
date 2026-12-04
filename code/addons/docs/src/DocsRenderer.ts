import type { DocsRenderFunction, Renderer } from 'storybook/internal/types';

let docs: typeof import('./render-docs.tsx') | undefined;

export class DocsRenderer<TRenderer extends Renderer> {
  public render: DocsRenderFunction<TRenderer>;

  public unmount: (element: HTMLElement) => void;

  constructor() {
    this.render = async (context, docsParameter, element) => {
      // Story views load this class through the package entry, so the docs blocks load on render.
      docs ??= await import('./render-docs.tsx');
      return docs.renderDocs(context, docsParameter, element);
    };

    this.unmount = (element) => {
      docs?.unmountElement(element);
    };
  }
}
