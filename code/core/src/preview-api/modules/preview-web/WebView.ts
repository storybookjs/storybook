import { logger } from 'storybook/internal/client-logger';
import type { PreparedStory } from 'storybook/internal/types';

import { parse } from 'picoquery';
import { dedent } from 'ts-dedent';

import { isReduceMotionEnabled } from '../../../shared/utils/is-reduced-motion-enabled.ts';
import type { View } from './View.ts';

const { document } = globalThis;

const PREPARING_DELAY = 100;

enum Mode {
  MAIN = 'MAIN',
  NOPREVIEW = 'NOPREVIEW',
  PREPARING_STORY = 'PREPARING_STORY',
  PREPARING_DOCS = 'PREPARING_DOCS',
  ERROR = 'ERROR',
}
const classes: Record<Mode, string> = {
  PREPARING_STORY: 'sb-show-preparing-story',
  PREPARING_DOCS: 'sb-show-preparing-docs',
  MAIN: 'sb-show-main',
  NOPREVIEW: 'sb-show-nopreview',
  ERROR: 'sb-show-errordisplay',
};

const layoutClassMap = {
  centered: 'sb-main-centered',
  fullscreen: 'sb-main-fullscreen',
  padded: 'sb-main-padded',
} as const;
type Layout = keyof typeof layoutClassMap | 'none';

const ANSI_ESCAPE_RE = /\x1b\[/;
let ansiConverterPromise: Promise<{ toHtml: (input: string) => string }> | undefined;

const getAnsiConverter = () => {
  ansiConverterPromise ??= import('ansi-to-html').then(({ default: AnsiToHtml }) => {
    return new AnsiToHtml({ escapeXML: true });
  });
  return ansiConverterPromise;
};

export class WebView implements View<HTMLElement> {
  private currentLayoutClass?: (typeof layoutClassMap)[keyof typeof layoutClassMap] | null;

  private testing = false;

  private preparingTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    // Special code for testing situations
    if (typeof document !== 'undefined') {
      const { __SPECIAL_TEST_PARAMETER__ } = parse(document.location.search.slice(1));
      switch (__SPECIAL_TEST_PARAMETER__) {
        case 'preparing-story': {
          this.showPreparingStory();
          this.testing = true;
          break;
        }
        case 'preparing-docs': {
          this.showPreparingDocs();
          this.testing = true;
          break;
        }
        default: // pass;
      }
    }
  }

  // Get ready to render a story, returning the element to render to
  prepareForStory(
    story: PreparedStory<any>,
    { scrollReset = true }: { scrollReset?: boolean } = {}
  ) {
    this.showStory();
    this.applyLayout(story.parameters.layout);

    // Only reset scroll when navigating to a new story or switching view modes, not on HMR
    // re-renders. Without this guard, hot-reloading a story file while scrolled down on a
    // tall story causes the page to jump back to the top.
    if (scrollReset) {
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
    }

    const storyRoot = this.storyRoot();
    this.applyHtmlLang(storyRoot, story.parameters.htmlLang);

    return storyRoot;
  }

  storyRoot(): HTMLElement {
    return document.getElementById('storybook-root')!;
  }

  prepareForDocs({ scrollReset = true }: { scrollReset?: boolean } = {}) {
    this.showMain();
    this.showDocs();
    this.applyLayout('fullscreen');

    // Only reset scroll when navigating to a new docs page, not on HMR re-renders.
    // Without this guard, hot-reloading a story file while scrolled down on a docs page
    // causes the page to jump back to the top.

    if (scrollReset) {
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
    }

    return this.docsRoot();
  }

  docsRoot(): HTMLElement {
    return document.getElementById('storybook-docs')!;
  }

  scrollToAnchor(hash: string) {
    // getElementById instead of querySelector: anchor ids (e.g. story ids) may contain
    // characters that are invalid in CSS selectors.
    const element = document.getElementById(decodeURIComponent(hash.substring(1)));
    element?.scrollIntoView({ behavior: isReduceMotionEnabled() ? 'instant' : 'smooth' });
  }

  applyLayout(layout: Layout = 'padded') {
    if (layout === 'none') {
      document.body.classList.remove(this.currentLayoutClass!);
      this.currentLayoutClass = null;
      return;
    }

    this.checkIfLayoutExists(layout);

    const layoutClass = layoutClassMap[layout];

    document.body.classList.remove(this.currentLayoutClass!);
    document.body.classList.add(layoutClass);
    this.currentLayoutClass = layoutClass;
  }

  /**
   * Injects a BCP-47 lang attribute to the story root, or removes it if `lang` is null.
   */
  applyHtmlLang(element: HTMLElement, lang?: string) {
    if (lang) {
      element.setAttribute('lang', lang);
    } else {
      element.removeAttribute('lang');
    }
  }

  checkIfLayoutExists(layout: keyof typeof layoutClassMap) {
    if (!layoutClassMap[layout]) {
      logger.warn(
        dedent`
          The desired layout: ${layout} is not a valid option.
          The possible options are: ${Object.keys(layoutClassMap).join(', ')}, none.
        `
      );
    }
  }

  showMode(mode: Mode) {
    clearTimeout(this.preparingTimeout);
    Object.keys(Mode).forEach((otherMode) => {
      if (otherMode === mode) {
        document.body.classList.add(classes[otherMode]);
      } else {
        document.body.classList.remove(classes[otherMode as Mode]);
      }
    });
  }

  showErrorDisplay({ message = '', stack = '' }) {
    let header = message;
    let detail = stack;
    const parts = message.split('\n');
    if (parts.length > 1) {
      [header] = parts;
      detail = parts.slice(1).join('\n').replace(/^\n/, '');
    }

    const messageEl = document.getElementById('error-message')!;
    const stackEl = document.getElementById('error-stack')!;
    messageEl.textContent = header;
    stackEl.textContent = detail;

    if (ANSI_ESCAPE_RE.test(header) || ANSI_ESCAPE_RE.test(detail)) {
      void getAnsiConverter().then((converter) => {
        if (messageEl.textContent === header) {
          messageEl.innerHTML = converter.toHtml(header);
        }
        if (stackEl.textContent === detail) {
          stackEl.innerHTML = converter.toHtml(detail);
        }
      });
    }

    this.showMode(Mode.ERROR);
  }

  showNoPreview() {
    if (this.testing) {
      return;
    }

    this.showMode(Mode.NOPREVIEW);

    // In storyshots this can get called and these two can be null
    this.storyRoot()?.setAttribute('hidden', 'true');
    this.docsRoot()?.setAttribute('hidden', 'true');
  }

  showPreparingStory({ immediate = false } = {}) {
    clearTimeout(this.preparingTimeout);

    if (immediate) {
      this.showMode(Mode.PREPARING_STORY);
    } else {
      this.preparingTimeout = setTimeout(
        () => this.showMode(Mode.PREPARING_STORY),
        PREPARING_DELAY
      );
    }
  }

  showPreparingDocs({ immediate = false } = {}) {
    clearTimeout(this.preparingTimeout);
    if (immediate) {
      this.showMode(Mode.PREPARING_DOCS);
    } else {
      this.preparingTimeout = setTimeout(() => this.showMode(Mode.PREPARING_DOCS), PREPARING_DELAY);
    }
  }

  showMain() {
    this.showMode(Mode.MAIN);
  }

  showDocs() {
    this.storyRoot().setAttribute('hidden', 'true');
    this.docsRoot().removeAttribute('hidden');
  }

  showStory() {
    this.docsRoot().setAttribute('hidden', 'true');
    this.storyRoot().removeAttribute('hidden');
  }

  showStoryDuringRender() {
    // When 'showStory' is called (at the start of rendering) we get rid of our display:none
    // from all children of the root (but keep the preparing spinner visible). This may mean
    // that very weird and high z-index stories are briefly visible.
    // See https://github.com/storybookjs/storybook/issues/16847 and
    //   http://localhost:9011/?path=/story/core-rendering--auto-focus (official SB)
    document.body.classList.add(classes.MAIN);
  }
}
