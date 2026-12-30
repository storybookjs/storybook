import type { ApplicationRef, NgModule } from '@angular/core';
import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import type { Subject } from 'rxjs';
import { BehaviorSubject } from 'rxjs';
import { stringify } from 'telejson';

import type { ICollection, StoryFnAngularReturnType } from '../types.ts';
import { getApplication } from './StorybookModule.ts';
import { storyPropsProvider } from './StorybookProvider.ts';
import { queueBootstrapping } from './utils/BootstrapQueue.ts';
import { PropertyExtractor } from './utils/PropertyExtractor.ts';

export type StoryRenderInfo = {
  storyFnAngular: StoryFnAngularReturnType;
  moduleMetadataSnapshot: string;
};

declare global {
  const STORYBOOK_ANGULAR_OPTIONS: {
    zoneless: boolean;
    propsTable?: import('@storybook/angular-cm').PropsTableMode;
  };
}

const applicationRefs = new Map<HTMLElement, ApplicationRef>();

const createTeardown = (targetDOMNode: HTMLElement) => {
  const applicationRef = applicationRefs.get(targetDOMNode);
  return () => {
    // Another story may have been rendered into the same element since.
    if (applicationRef && applicationRefs.get(targetDOMNode) === applicationRef) {
      AbstractRenderer.resetApplications(targetDOMNode);
    }
  };
};

/**
 * Attribute name for the story UID that may be written to the targetDOMNode.
 *
 * If a target DOM node has a story UID attribute, it will be used as part of the selector for the
 * Angular component.
 */
export const STORY_UID_ATTRIBUTE = 'data-sb-story-uid';

export abstract class AbstractRenderer {
  /** Wait and destroy the platform */
  public static resetApplications(domNode?: HTMLElement) {
    applicationRefs.forEach((appRef, appDOMNode) => {
      if (domNode && appDOMNode !== domNode) {
        return;
      }
      // The map holds appDOMNode strongly. Drop the entry first, or a detached
      // node and its destroyed appRef stay in memory for the whole session.
      applicationRefs.delete(appDOMNode);
      if (appRef.destroyed) {
        return;
      }
      try {
        // componentRef.destroy runs remove(appRef.components, componentRef).
        // Copy the array first, or the loop skips the next component.
        const components = appRef.components.slice();
        // Destroy the views now, while the injector is still alive. A teardown
        // path that reads the injector throws NG0205 after it is destroyed.
        components.forEach((componentRef) => componentRef.destroy());
      } finally {
        appRef.destroy();
      }
    });
  }

  protected previousStoryRenderInfo = new Map<HTMLElement, StoryRenderInfo>();

  // Observable to change the properties dynamically without reloading angular module&component
  protected storyProps$?: Subject<ICollection | undefined>;

  protected abstract beforeFullRender(domNode?: HTMLElement): Promise<void>;

  /**
   * Bootstrap main angular module with main component or send only new `props` with storyProps$
   *
   * @param storyFnAngular {StoryFnAngularReturnType}
   * @param forced {boolean} If :
   *
   *   - True render will only use the StoryFn `props' in storyProps observable that will update sotry's
   *       component/template properties. Improves performance without reloading the whole
   *       module&component if props changes
   *   - False fully recharges or initializes angular module & component
   *
   * @param component {Component}
   */
  public async render({
    storyId,
    storyFnAngular,
    forced,
    component,
    targetDOMNode,
  }: {
    storyId: string;
    storyFnAngular: StoryFnAngularReturnType;
    forced: boolean;
    component?: any;
    targetDOMNode: HTMLElement;
  }): Promise<void | (() => void)> {
    const targetSelector = this.generateTargetSelectorFromStoryId(storyId);

    const newStoryProps$ = new BehaviorSubject<ICollection | undefined>(storyFnAngular.props);

    const fullRendererRequired = this.fullRendererRequired({
      targetDOMNode,
      storyFnAngular,
      moduleMetadata: {
        ...storyFnAngular.moduleMetadata,
      },
      forced,
    });
    if (this.storyProps$ && !fullRendererRequired) {
      this.storyProps$.next(storyFnAngular.props);

      return createTeardown(targetDOMNode);
    }

    await this.beforeFullRender(targetDOMNode);

    // Complete last BehaviorSubject and set a new one for the current module
    if (this.storyProps$) {
      this.storyProps$.complete();
    }
    this.storyProps$ = newStoryProps$;

    this.initAngularRootElement(targetDOMNode, targetSelector, storyId);

    const analyzedMetadata = new PropertyExtractor(storyFnAngular.moduleMetadata, component);
    await analyzedMetadata.init();

    const storyUid = this.generateStoryUIdFromRawStoryUid(
      targetDOMNode.getAttribute(STORY_UID_ATTRIBUTE)
    );
    const componentSelector = storyUid !== null ? `${targetSelector}[${storyUid}]` : targetSelector;
    if (storyUid !== null) {
      const element = targetDOMNode.querySelector(targetSelector);
      if (!element) {
        throw new Error(`Storybook could not find the story root element "${targetSelector}"`);
      }
      element.toggleAttribute(storyUid, true);
    }

    const application = getApplication({
      storyFnAngular,
      component,
      targetSelector: componentSelector,
      analyzedMetadata,
    });

    const providers = [
      storyPropsProvider(newStoryProps$),
      ...analyzedMetadata.applicationProviders,
      ...(storyFnAngular.applicationConfig?.providers ?? []),
    ];

    if (STORYBOOK_ANGULAR_OPTIONS?.zoneless) {
      providers.unshift(provideZonelessChangeDetection());
    }

    const applicationRef = await queueBootstrapping(() => {
      return bootstrapApplication(application, {
        ...storyFnAngular.applicationConfig,
        providers,
      });
    });

    applicationRefs.set(targetDOMNode, applicationRef);

    return createTeardown(targetDOMNode);
  }

  /**
   * Only ASCII alphanumerics can be used as HTML tag name. https://html.spec.whatwg.org/#elements-2
   *
   * Therefore, stories break when non-ASCII alphanumerics are included in target selector.
   * https://github.com/storybookjs/storybook/issues/15147
   *
   * This method returns storyId when it doesn't contain any non-ASCII alphanumerics. Otherwise, it
   * generates a valid HTML tag name from storyId by removing non-ASCII alphanumerics from storyId,
   * prefixing "sb-", and suffixing "-component"
   *
   * @memberof AbstractRenderer
   * @protected
   */
  protected generateTargetSelectorFromStoryId(id: string) {
    const invalidHtmlTag = /[^A-Za-z0-9-]/g;
    const storyIdIsInvalidHtmlTagName = invalidHtmlTag.test(id);
    if (!storyIdIsInvalidHtmlTagName) {
      return id;
    }
    const cleaned = id.replace(invalidHtmlTag, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return cleaned ? `sb-${cleaned}-component` : 'sb-story-component';
  }

  /**
   * The story UID is interpolated into a CSS attribute selector
   * (`${targetSelector}[${storyUid}]`) at bootstrap. Anything outside
   * `[A-Za-z0-9_-]` — accents, emoji, Cyrillic, CJK, etc. — makes the
   * selector invalid (see https://github.com/storybookjs/storybook/issues/29132
   * for the accent case). Decompose accents first so the base letter survives,
   * then drop the rest. Fall back to a stable token when nothing remains so
   * `document.querySelector` still gets a valid input.
   *
   * @memberof AbstractRenderer
   * @protected
   */
  protected generateStoryUIdFromRawStoryUid(rawStoryUid: string | null) {
    if (rawStoryUid === null) {
      return rawStoryUid;
    }

    const accentCharacters = /[\u0300-\u036f]/g;
    const invalidSelectorChar = /[^A-Za-z0-9_-]/g;
    const stripped = rawStoryUid
      .normalize('NFD')
      .replace(accentCharacters, '')
      .replace(invalidSelectorChar, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (!stripped) {
      return 'sb-story-uid';
    }
    // A CSS identifier may not start with a digit, so the attribute name in
    // `[storyUid]` would otherwise be rejected when the rawStoryUid had only
    // non-ASCII chars before its counter (e.g. `\ud83d\ude00--\u0431\u0430\u0440-1` -> `1`).
    return /^\d/.test(stripped) ? `sb-${stripped}` : stripped;
  }

  /** Adds DOM element that angular will use as bootstrap component. */
  protected initAngularRootElement(
    targetDOMNode: HTMLElement,
    targetSelector: string,
    _storyId: string
  ) {
    targetDOMNode.innerHTML = '';
    targetDOMNode.appendChild(document.createElement(targetSelector));
  }

  private fullRendererRequired({
    targetDOMNode,
    storyFnAngular,
    moduleMetadata,
    forced,
  }: {
    targetDOMNode: HTMLElement;
    storyFnAngular: StoryFnAngularReturnType;
    moduleMetadata: NgModule;
    forced: boolean;
  }) {
    const previousStoryRenderInfo = this.previousStoryRenderInfo.get(targetDOMNode);

    const currentStoryRender = {
      storyFnAngular,
      moduleMetadataSnapshot: stringify(moduleMetadata, { maxDepth: 50 }),
    };

    this.previousStoryRenderInfo.set(targetDOMNode, currentStoryRender);

    // check `forceRender` of story RenderContext
    if (!forced) {
      return true;
    }

    // there is nothing to update when the last bootstrap failed
    if (!applicationRefs.has(targetDOMNode)) {
      return true;
    }

    return (
      !previousStoryRenderInfo || !this.canUpdateProps(previousStoryRenderInfo, currentStoryRender)
    );
  }

  protected canUpdateProps(previous: StoryRenderInfo, current: StoryRenderInfo) {
    const hasChangedTemplate =
      !!current.storyFnAngular?.template &&
      previous.storyFnAngular?.template !== current.storyFnAngular.template;

    return (
      !hasChangedTemplate && current.moduleMetadataSnapshot === previous.moduleMetadataSnapshot
    );
  }
}
