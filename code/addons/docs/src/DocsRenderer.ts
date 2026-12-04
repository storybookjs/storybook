import type { DocsRenderFunction, Renderer } from 'storybook/internal/types';

let docs: typeof import('./render-docs.tsx') | undefined;

// The package entry is on the path to the first story, so the docs blocks are not imported here.
const loadDocs = async () => (docs ??= await import('./render-docs.tsx'));

export const preloadDocs = () => {
  // `render()` loads the docs again and reports the failure.
  loadDocs().catch(() => {});
};

export class DocsRenderer<TRenderer extends Renderer> {
  public render: DocsRenderFunction<TRenderer>;

  public unmount: (element: HTMLElement) => void;

  constructor() {
    this.render = async (context, docsParameter, element) => {
      const { renderDocs } = await loadDocs();
      return renderDocs(context, docsParameter, element);
    };

    this.unmount = (element) => {
      docs?.unmountElement(element);
    };
  }
}
