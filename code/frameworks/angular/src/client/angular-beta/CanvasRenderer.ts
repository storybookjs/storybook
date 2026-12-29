import { AbstractRenderer, type RenderOptions } from './AbstractRenderer.ts';

export class CanvasRenderer extends AbstractRenderer {
  public async render(options: RenderOptions): Promise<void | (() => void)> {
    await super.render(options);
  }

  async beforeFullRender(): Promise<void> {
    CanvasRenderer.resetApplications();
  }
}
