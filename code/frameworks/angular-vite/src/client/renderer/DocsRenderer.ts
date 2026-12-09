import { DOCS_RENDERED, STORY_CHANGED } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';

import type { ICollection, Parameters, StoryFnAngularReturnType } from '../types.ts';
import { AbstractRenderer, STORY_UID_ATTRIBUTE } from './AbstractRenderer.ts';
import { getNextStoryUID } from './utils/StoryUID.ts';

export class DocsRenderer extends AbstractRenderer {
  public async render(options: {
    storyId: string;
    storyFnAngular: StoryFnAngularReturnType;
    forced: boolean;
    typed?: boolean;
    skeleton?: string;
    keptProps?: ICollection;
    component: any;
    parameters: Parameters;
    targetDOMNode: HTMLElement;
  }) {
    const channel = addons.getChannel();
    /**
     * Destroy and recreate the PlatformBrowserDynamic of angular For several stories to be rendered
     * in the same docs we should not destroy angular between each rendering but do it when the
     * rendered stories are not needed anymore.
     *
     * Note for improvement: currently there is one event per story rendered in the doc. But one
     * event could be enough for the whole docs
     */
    channel.once(STORY_CHANGED, async () => {
      await DocsRenderer.resetApplications();
    });

    /**
     * Destroy and recreate the PlatformBrowserDynamic of angular when doc re render. Allows to call
     * ngOnDestroy of angular for previous component
     */
    channel.once(DOCS_RENDERED, async () => {
      await DocsRenderer.resetApplications();
    });

    // A story whose code was typed in keeps its app where only its props changed, as on its own
    // page. Any other story is drawn afresh on every change, as a docs page always drew it.
    await super.render({ ...options, forced: options.forced && options.typed === true });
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
