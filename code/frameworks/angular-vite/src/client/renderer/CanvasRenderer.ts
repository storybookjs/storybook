import type { ICollection, Parameters, StoryFnAngularReturnType } from '../types.ts';
import { AbstractRenderer } from './AbstractRenderer.ts';

export class CanvasRenderer extends AbstractRenderer {
  public async render(options: {
    storyId: string;
    storyFnAngular: StoryFnAngularReturnType;
    forced: boolean;
    skeleton?: string;
    keptProps?: ICollection;
    parameters: Parameters;
    component: any;
    targetDOMNode: HTMLElement;
  }) {
    await super.render(options);
  }

  async beforeFullRender(): Promise<void> {
    CanvasRenderer.resetApplications();
  }
}
