import type { Parameters, StoryFnAngularReturnType } from '../types.ts';
import { AbstractRenderer, STORY_UID_ATTRIBUTE } from './AbstractRenderer.ts';
import { getNextStoryUID } from './utils/StoryUID.ts';

export class DocsRenderer extends AbstractRenderer {
  public async render(options: {
    storyId: string;
    storyFnAngular: StoryFnAngularReturnType;
    forced: boolean;
    component: any;
    parameters: Parameters;
    targetDOMNode: HTMLElement;
  }) {
    await super.render({ ...options, forced: false });

    return () => DocsRenderer.resetApplications(options.targetDOMNode);
  }

  async beforeFullRender(domNode?: HTMLElement): Promise<void> {
    DocsRenderer.resetApplications(domNode);
  }

  protected override initAngularRootElement(
    targetDOMNode: HTMLElement,
    targetSelector: string,
    storyId: string
  ): void {
    super.initAngularRootElement(targetDOMNode, targetSelector, storyId);

    targetDOMNode.setAttribute(STORY_UID_ATTRIBUTE, getNextStoryUID(storyId));
  }
}
