export interface StoryStylesProvider {
  getStylesForImportPath: (importPath: string) => Promise<string[]> | string[];
  getElementStyleId?: (element: Element) => string | null;
  invalidate?: () => void;
}

type StyleElement = HTMLStyleElement | HTMLLinkElement;

function isStyleElement(node: Node): node is StyleElement {
  if (!(node instanceof Element)) {
    return false;
  }
  const tagName = node.tagName.toUpperCase();
  if (tagName === 'STYLE') {
    return true;
  }
  if (tagName !== 'LINK') {
    return false;
  }
  const rel = node.getAttribute('rel');
  return typeof rel === 'string' && rel.toLowerCase().split(/\s+/).includes('stylesheet');
}

function getAllStyleElements(): StyleElement[] {
  if (typeof document === 'undefined') {
    return [];
  }
  return Array.from(document.querySelectorAll('style, link[rel~="stylesheet"]'));
}

export class StylesheetManager {
  private baselineElements = new WeakSet<Element>();

  private baselineStyleIds = new Set<string>();

  private knownStoryStyleIds = new Set<string>();

  private activeStyleIds = new Set<string>();

  private activeImportPaths: string[] = [];

  private importPathStylesCache = new Map<string, string[]>();

  private inFlightLookups = new Map<string, Promise<string[]>>();

  private originalMedia = new WeakMap<Element, string | null>();

  private disabledElements = new WeakSet<Element>();

  private observer?: MutationObserver;

  private updateVersion = 0;

  private cacheEpoch = 0;

  private getProvider(): StoryStylesProvider | undefined {
    if (globalThis.FEATURES?.isolateStoryStyles === false) {
      return undefined;
    }
    return globalThis.__STORYBOOK_STORY_STYLES__;
  }

  isEnabled(): boolean {
    return Boolean(this.getProvider());
  }

  private getStyleId(element: Element, provider: StoryStylesProvider): string | null {
    if (provider.getElementStyleId) {
      return provider.getElementStyleId(element);
    }
    return (
      element.getAttribute('data-vite-dev-id') ?? element.getAttribute('data-sb-style-id') ?? null
    );
  }

  captureBaseline() {
    const provider = this.getProvider();
    for (const el of getAllStyleElements()) {
      if (provider) {
        const styleId = this.getStyleId(el, provider);
        if (styleId && this.knownStoryStyleIds.has(styleId)) {
          continue;
        }
        if (styleId) {
          this.baselineStyleIds.add(styleId);
        }
      }
      this.baselineElements.add(el);
    }
    this.startObserving();
  }

  private startObserving() {
    if (
      this.observer ||
      typeof document === 'undefined' ||
      typeof MutationObserver === 'undefined' ||
      !document.head
    ) {
      return;
    }
    this.observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (isStyleElement(node)) {
            this.reconcile();
            return;
          }
        }
      }
    });
    this.observer.observe(document.head, { childList: true });
  }

  dispose() {
    this.observer?.disconnect();
    this.observer = undefined;
  }

  invalidate() {
    this.cacheEpoch += 1;
    this.importPathStylesCache.clear();
    this.inFlightLookups.clear();
    this.getProvider()?.invalidate?.();
  }

  private resolveStylesForImportPath(
    importPath: string,
    provider: StoryStylesProvider
  ): Promise<string[]> {
    const cached = this.importPathStylesCache.get(importPath);
    if (cached) {
      return Promise.resolve(cached);
    }
    const existing = this.inFlightLookups.get(importPath);
    if (existing) {
      return existing;
    }

    const epoch = this.cacheEpoch;
    const promise = Promise.resolve(provider.getStylesForImportPath(importPath)).then(
      (styles) => {
        if (epoch === this.cacheEpoch) {
          this.importPathStylesCache.set(importPath, styles);
          for (const styleId of styles) {
            this.knownStoryStyleIds.add(styleId);
          }
        }
        if (this.inFlightLookups.get(importPath) === promise) {
          this.inFlightLookups.delete(importPath);
        }
        return styles;
      },
      (err) => {
        if (this.inFlightLookups.get(importPath) === promise) {
          this.inFlightLookups.delete(importPath);
        }
        throw err;
      }
    );

    this.inFlightLookups.set(importPath, promise);
    return promise;
  }

  async syncImportPaths(importPaths: string[]): Promise<void> {
    const provider = this.getProvider();
    if (!provider || importPaths.length === 0) {
      return;
    }
    await Promise.all(
      importPaths.map((importPath) => this.resolveStylesForImportPath(importPath, provider))
    );
    this.reconcile();
  }

  async setActiveImportPaths(importPaths: string[]): Promise<void> {
    const uniquePaths = Array.from(new Set(importPaths));
    this.activeImportPaths = uniquePaths;
    const version = ++this.updateVersion;

    const provider = this.getProvider();
    if (!provider) {
      return;
    }

    const perPathStyles = await Promise.all(
      uniquePaths.map((importPath) => this.resolveStylesForImportPath(importPath, provider))
    );

    if (version !== this.updateVersion) {
      this.reconcile();
      return;
    }

    const nextActiveStyleIds = new Set<string>();
    for (const styles of perPathStyles) {
      for (const styleId of styles) {
        nextActiveStyleIds.add(styleId);
      }
    }
    this.activeStyleIds = nextActiveStyleIds;
    this.reconcile();
  }

  async refreshActiveImportPaths(): Promise<void> {
    this.invalidate();
    await this.setActiveImportPaths(this.activeImportPaths);
  }

  reconcile() {
    const provider = this.getProvider();
    if (!provider) {
      return;
    }

    this.startObserving();

    for (const el of getAllStyleElements()) {
      if (this.baselineElements.has(el)) {
        this.enableElement(el);
        continue;
      }

      const styleId = this.getStyleId(el, provider);
      if (!styleId) {
        continue;
      }

      if (this.baselineStyleIds.has(styleId) || this.activeStyleIds.has(styleId)) {
        this.enableElement(el);
      } else if (this.knownStoryStyleIds.has(styleId)) {
        this.disableElement(el);
      }
    }
  }

  private disableElement(el: StyleElement) {
    if (!this.disabledElements.has(el)) {
      this.originalMedia.set(el, el.getAttribute('media'));
      this.disabledElements.add(el);
    }
    el.setAttribute('media', 'not all');
    el.setAttribute('data-sb-style-disabled', 'true');
    if ('disabled' in el) {
      el.disabled = true;
    }
    if (el.sheet) {
      el.sheet.disabled = true;
    }
  }

  private enableElement(el: StyleElement) {
    if (!this.disabledElements.has(el)) {
      return;
    }
    const original = this.originalMedia.get(el) ?? null;
    if (original === null) {
      el.removeAttribute('media');
    } else {
      el.setAttribute('media', original);
    }
    el.removeAttribute('data-sb-style-disabled');
    this.disabledElements.delete(el);
    if ('disabled' in el) {
      el.disabled = false;
    }
    if (el.sheet) {
      el.sheet.disabled = false;
    }
  }
}
