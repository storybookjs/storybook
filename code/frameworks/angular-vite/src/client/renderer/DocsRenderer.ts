import type { StoryFnAngularReturnType } from '../types.ts';
import { AbstractRenderer, STORY_UID_ATTRIBUTE, type StoryRenderInfo } from './AbstractRenderer.ts';
import { getNextStoryUID } from './utils/StoryUID.ts';

const isSame = (previous: unknown, current: unknown) =>
  Array.isArray(previous) && Array.isArray(current)
    ? previous.length === current.length && previous.every((item, i) => item === current[i])
    : previous === current;

const isSameMetadata = (previous: StoryFnAngularReturnType, current: StoryFnAngularReturnType) =>
  isSame(previous.template, current.template) &&
  isSame(previous.styles, current.styles) &&
  isSame(previous.applicationConfig?.providers, current.applicationConfig?.providers) &&
  (['declarations', 'entryComponents', 'imports', 'schemas', 'providers'] as const).every((field) =>
    isSame(previous.moduleMetadata?.[field], current.moduleMetadata?.[field])
  );

export class DocsRenderer extends AbstractRenderer {
  // A provider's factory can close over globals, which only shows as a new provider object.
  protected override canUpdateProps(previous: StoryRenderInfo, current: StoryRenderInfo) {
    const { props: currentProps = {} } = current.storyFnAngular;
    // Updating props does not reset the ones that are gone.
    const keepsProps = Object.keys(previous.storyFnAngular.props ?? {}).every(
      (key) => key in currentProps
    );
    return (
      keepsProps &&
      super.canUpdateProps(previous, current) &&
      isSameMetadata(previous.storyFnAngular, current.storyFnAngular)
    );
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
