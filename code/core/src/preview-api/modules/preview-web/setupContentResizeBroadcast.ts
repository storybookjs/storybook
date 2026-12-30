import {
  IFRAME_RESIZE_CONTEXT,
  IFRAME_RESIZE_REQUEST_CONTEXT,
  iframeResizeViewportsEqual,
} from '../../../shared/constants/iframe-resize.ts';
import type { ResolvedViewportDimensions } from '../../../viewport/resolveViewport.ts';

import { shouldEmbed, shouldResizeDocs } from './embedMode.ts';
import { shouldFreeze } from './setupStoryFreezer.ts';

const EMBED_STYLE_ID = 'storybook-embed-sizing';
const EMBED_UI_STYLE_ID = 'storybook-embed-ui';

const IGNORE_TAGS = new Set([
  'area',
  'base',
  'body',
  'head',
  'link',
  'map',
  'meta',
  'nobr',
  'optgroup',
  'option',
  'script',
  'style',
  'template',
  'title',
  'track',
  'wbr',
]);

const REPLACED_OR_CONTROL_TAGS = new Set([
  'button',
  'canvas',
  'embed',
  'iframe',
  'img',
  'input',
  'object',
  'select',
  'svg',
  'textarea',
  'video',
]);

const BLOCK_LEVEL_TAGS = [
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
] as const;

const descendantSelector = `* ${Array.from(IGNORE_TAGS)
  .map((tag) => `:not(${tag})`)
  .join('')}`;

const isTransparentColor = (color: string): boolean => {
  if (!color || color === 'transparent') {
    return true;
  }

  const match = color.match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+)\s*)?\)/);
  if (match) {
    const alpha = match[1] !== undefined ? parseFloat(match[1]) : 1;
    return alpha === 0;
  }

  return false;
};

const hasVisibleDecoration = (style: CSSStyleDeclaration): boolean => {
  if (style.backgroundImage && style.backgroundImage !== 'none') {
    return true;
  }
  if (!isTransparentColor(style.backgroundColor)) {
    return true;
  }

  for (const property of [
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
  ] as const) {
    if (parseFloat(style[property]) > 0) {
      return true;
    }
  }

  for (const property of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
    if (parseFloat(style[property]) > 0) {
      return true;
    }
  }

  if (style.boxShadow && style.boxShadow !== 'none') {
    return true;
  }

  return parseFloat(style.outlineWidth) > 0;
};

const isReplacedOrControl = (element: Element): boolean => {
  return REPLACED_OR_CONTROL_TAGS.has(element.tagName.toLowerCase());
};

const hasDirectText = (element: Element): boolean => {
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      return true;
    }
  }

  return false;
};

const isStretchedToParent = (element: Element): boolean => {
  const parent = element.parentElement;
  if (!parent) {
    return false;
  }

  const elementRect = element.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();

  return elementRect.width > 0 && Math.abs(elementRect.width - parentRect.width) < 1;
};

const hasExplicitWidth = (style: CSSStyleDeclaration): boolean => {
  const { width } = style;
  if (!width || width === 'auto') {
    return false;
  }

  return width !== 'fit-content' && width !== 'max-content' && width !== 'min-content';
};

const coversViewport = (element: Element): boolean => {
  const rect = element.getBoundingClientRect();

  return (
    rect.width >= window.innerWidth - 1 &&
    rect.height >= window.innerHeight - 1 &&
    rect.top <= 1 &&
    rect.left <= 1
  );
};

/**
 * Full-viewport fixed underlays (e.g. Select/Popover dismiss layers) are tracked on
 * `document.body` but should not inflate embed thumbnail dimensions.
 */
export const isViewportOverlayUnderlay = (element: Element): boolean => {
  const style = window.getComputedStyle(element);

  if (style.position !== 'fixed' && style.position !== 'absolute') {
    return false;
  }

  if (hasVisibleDecoration(style) || isReplacedOrControl(element) || hasDirectText(element)) {
    return false;
  }

  return coversViewport(element);
};

/**
 * Layout-only wrappers that stretch to their parent without painting anything visible.
 * Their descendants carry the intrinsic size we want for embed thumbnails.
 */
export const isPassThroughContainer = (element: Element): boolean => {
  const style = window.getComputedStyle(element);

  if (style.display === 'contents') {
    return true;
  }

  if (hasVisibleDecoration(style) || isReplacedOrControl(element) || hasDirectText(element)) {
    return false;
  }

  if (hasExplicitWidth(style)) {
    return false;
  }

  return isStretchedToParent(element);
};

/**
 * Viewport-sized decorative layers (such as modal backdrops) should not determine
 * the intrinsic size of a story. Their dimensions follow the iframe viewport.
 */
const isViewportBackdrop = (element: Element): boolean => {
  const style = window.getComputedStyle(element);
  if (style.position !== 'fixed' && style.position !== 'absolute') {
    return false;
  }

  return (
    coversViewport(element) &&
    hasVisibleDecoration(style) &&
    !isReplacedOrControl(element) &&
    !hasDirectText(element)
  );
};

const shouldExcludeFromMeasurement = (element: Element): boolean => {
  return isPassThroughContainer(element) || isViewportOverlayUnderlay(element);
};

const getMeasurableElements = (elements: Iterable<Element>): Element[] => {
  const all = [...elements];
  const measurable = all.filter((element) => !shouldExcludeFromMeasurement(element));

  return measurable.length > 0 ? measurable : all;
};

const getBodyPadding = (
  documentRef: Document
): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} => {
  const style = window.getComputedStyle(documentRef.body);
  return {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
};

const getElementScale = (element: HTMLElement | null): { x: number; y: number } => {
  if (!element) {
    return { x: 1, y: 1 };
  }

  const rect = element.getBoundingClientRect();
  return {
    x: element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1,
    y: element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1,
  };
};

type MeasurementPolicy = {
  /** Include the root's vertical border box and its horizontal padding in Docs measurements. */
  includeRootBox: boolean;
  excludeViewportBackdrops: boolean;
  scaleMargins: boolean;
};

const EMBED_MEASUREMENT_POLICY: MeasurementPolicy = {
  includeRootBox: false,
  excludeViewportBackdrops: false,
  scaleMargins: false,
};

const getDimensions = (
  elements: Iterable<Element>,
  documentRef: Document,
  policy: MeasurementPolicy
): { width: number; height: number } => {
  let minTop = Infinity;
  let minLeft = Infinity;
  let maxBottom = -Infinity;
  let maxRight = -Infinity;

  const includeBounds = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const computedStyle = window.getComputedStyle(element);
    const scale = policy.scaleMargins ? getElementScale(element as HTMLElement) : { x: 1, y: 1 };
    const marginTop = (parseFloat(computedStyle.marginTop) || 0) * scale.y;
    const marginLeft = (parseFloat(computedStyle.marginLeft) || 0) * scale.x;
    const marginBottom = (parseFloat(computedStyle.marginBottom) || 0) * scale.y;
    const marginRight = (parseFloat(computedStyle.marginRight) || 0) * scale.x;

    minTop = Math.min(minTop, rect.top - marginTop);
    minLeft = Math.min(minLeft, rect.left - marginLeft);
    maxBottom = Math.max(maxBottom, rect.bottom + marginBottom);
    maxRight = Math.max(maxRight, rect.right + marginRight);
  };

  const root = documentRef.getElementById('storybook-root');
  for (const element of getMeasurableElements(elements)) {
    // In Docs mode the root is observed separately so inline line-box changes
    // trigger a remeasure, but its stretched width must not become intrinsic.
    if (policy.includeRootBox && element === root) {
      continue;
    }
    // Keep intrinsic descendant bounds, including overflowing and fixed content.
    // Only ignore viewport-sized decorative backdrops, which mirror the iframe
    // viewport and would otherwise make each resize measurement grow again.
    if (policy.excludeViewportBackdrops && isViewportBackdrop(element)) {
      continue;
    }
    includeBounds(element);
  }

  const hasIntrinsicBounds = minTop !== Infinity;
  if (!hasIntrinsicBounds && root) {
    // The root rectangle already includes its own padding; don't add it twice.
    includeBounds(root);
  }

  // The root border box includes inline line boxes and its own padding. Keep its
  // vertical layout contribution, while descendant bounds still capture overflow.
  // Do not use its width: the root commonly stretches to the iframe viewport.
  const rootStyle = root ? window.getComputedStyle(root) : undefined;
  const rootScale = getElementScale(root);
  if (policy.includeRootBox && root) {
    const rootRect = root.getBoundingClientRect();
    const rootElement = root as HTMLElement;
    // A max-height: 100% rule in centered Docs layouts can constrain the root's
    // border box to the iframe viewport while inline line boxes overflow it.
    // scrollHeight retains that full vertical layout extent; convert it to the
    // same visual coordinate system as getBoundingClientRect().
    const rootLayoutHeight = Math.max(rootElement.offsetHeight, rootElement.scrollHeight);
    const rootVisualHeight = Math.max(rootRect.height, rootLayoutHeight * rootScale.y);
    minTop = Math.min(minTop, rootRect.top);
    maxBottom = Math.max(maxBottom, rootRect.top + rootVisualHeight);
  }

  const bodyPadding = getBodyPadding(documentRef);
  const bodyScale = getElementScale(documentRef.body);
  const rootPaddingRight =
    policy.includeRootBox && hasIntrinsicBounds
      ? (parseFloat(rootStyle?.paddingRight || '') || 0) * rootScale.x
      : 0;
  const rootPaddingLeft =
    policy.includeRootBox && hasIntrinsicBounds
      ? (parseFloat(rootStyle?.paddingLeft || '') || 0) * rootScale.x
      : 0;
  const contentWidth = maxRight - minLeft;
  const contentHeight = maxBottom - minTop;

  return {
    width: Math.ceil(
      contentWidth +
        bodyPadding.left * bodyScale.x +
        bodyPadding.right * bodyScale.x +
        rootPaddingLeft +
        rootPaddingRight
    ),
    height: Math.ceil(
      contentHeight +
        bodyPadding.top * bodyScale.y +
        bodyPadding.bottom * bodyScale.y
    ),
  };
};

const getTrackedElements = (includeStoryRoot = false): Set<Element> => {
  const elements = new Set<Element>();
  const storyRoot = includeStoryRoot ? document.getElementById('storybook-root') : null;
  if (storyRoot) {
    elements.add(storyRoot);
  }

  const nodes = [
    ...Array.from(document.getElementById('storybook-root')?.children || []),
    ...Array.from(document.body.children).filter((child) => !child.id.startsWith('storybook-')),
  ];
  for (const node of nodes) {
    if (node instanceof Element && !IGNORE_TAGS.has(node.tagName.toLowerCase())) {
      elements.add(node);
      for (const descendant of Array.from(node.querySelectorAll(descendantSelector))) {
        elements.add(descendant);
      }
    }
  }

  return elements;
};

const injectEmbedSizingStyles = (documentRef: Document): void => {
  if (documentRef.getElementById(EMBED_STYLE_ID)) {
    return;
  }

  const style = documentRef.createElement('style');
  style.id = EMBED_STYLE_ID;
  // `:where` is used so the selector has a specificity of 0, allowing overrides
  style.textContent = `${`:where(#storybook-root > :is(${BLOCK_LEVEL_TAGS.join(', ')}))`} {
    width: fit-content;
    max-width: 100%;
  }`;
  documentRef.head.appendChild(style);
};

const removeEmbedSizingStyles = (documentRef: Document): void => {
  documentRef.getElementById(EMBED_STYLE_ID)?.remove();
};

/** Review thumbnails draw their own loader outside the scale wrapper. */
const injectEmbedUiStyles = (documentRef: Document): void => {
  if (documentRef.getElementById(EMBED_UI_STYLE_ID)) {
    return;
  }

  const style = documentRef.createElement('style');
  style.id = EMBED_UI_STYLE_ID;
  style.textContent = `
    .sb-preparing-story,
    .sb-preparing-docs {
      display: none !important;
    }
  `;
  documentRef.head.appendChild(style);
};

let lastDimensions: {
  width: number;
  height: number;
  viewport?: ResolvedViewportDimensions;
} | null = null;

const hasViewportRelativeHeight = (
  root: HTMLElement | null,
  windowRef: Window,
  documentRef: Document
): boolean => {
  if (!root) {
    return false;
  }

  const viewportLength = /(?:^|[^\w.-])(?:\d*\.)?\d+(?:svh|lvh|dvh|vh)\b/i;
  const properties = ['height', 'min-height', 'max-height'] as const;
  const elements = [root, ...root.querySelectorAll<HTMLElement>('*')];
  const hasViewportLength = (style: CSSStyleDeclaration) =>
    properties.some((property) => viewportLength.test(style.getPropertyValue(property)));

  if (
    elements.some(
      (element) =>
        hasViewportLength(element.style) ||
        hasViewportLength(windowRef.getComputedStyle(element))
    )
  ) {
    return true;
  }

  const matchesRules = (rules: CSSRuleList, element: HTMLElement): boolean => {
    for (const rule of Array.from(rules)) {
      if (typeof CSSRule !== 'undefined' && rule.type === CSSRule.MEDIA_RULE) {
        const mediaRule = rule as CSSMediaRule;
        if (
          typeof windowRef.matchMedia === 'function' &&
          !windowRef.matchMedia(mediaRule.conditionText).matches
        ) {
          continue;
        }
      }

      if (typeof CSSRule !== 'undefined' && rule.type === CSSRule.SUPPORTS_RULE) {
        const supportsRule = rule as CSSSupportsRule;
        if (
          typeof windowRef.CSS?.supports === 'function' &&
          !windowRef.CSS.supports(supportsRule.conditionText)
        ) {
          continue;
        }
      }

      if (typeof CSSRule !== 'undefined' && rule.type === CSSRule.STYLE_RULE) {
        const styleRule = rule as CSSStyleRule;
        let matches = false;
        try {
          matches = element.matches(styleRule.selectorText);
        } catch {
          // Ignore selectors this browser does not support.
        }
        if (matches && hasViewportLength(styleRule.style)) {
          return true;
        }
      }

      if ('cssRules' in rule && matchesRules((rule as CSSGroupingRule).cssRules, element)) {
        return true;
      }

      if (typeof CSSRule !== 'undefined' && rule.type === CSSRule.IMPORT_RULE) {
        const importedSheet = (rule as CSSImportRule).styleSheet;
        if (importedSheet) {
          try {
            if (matchesRules(importedSheet.cssRules, element)) {
              return true;
            }
          } catch {
            // Cross-origin stylesheets cannot be inspected; computed styles above still apply.
          }
        }
      }
    }
    return false;
  };

  const styleSheets = Array.from(documentRef.styleSheets);
  for (const element of elements) {
    for (const styleSheet of styleSheets) {
      try {
        if (matchesRules(styleSheet.cssRules, element)) {
          return true;
        }
      } catch {
        // Cross-origin stylesheets cannot be inspected; computed styles above still apply.
      }
    }
  }

  return false;
};

const getDocsDimensions = (
  elements: Set<Element>,
  windowRef: Window,
  documentRef: Document
): { width: number; height: number } => {
  const measured = getDimensions(elements, documentRef, {
    includeRootBox: true,
    excludeViewportBackdrops: true,
    scaleMargins: true,
  });
  const root = documentRef.getElementById('storybook-root');
  const rootRect = root?.getBoundingClientRect();
  const rootStyle = root ? windowRef.getComputedStyle(root) : undefined;
  const rootScale = getElementScale(root);
  const bodyPadding = getBodyPadding(documentRef);
  const bodyScale = getElementScale(documentRef.body);
  const rootPaddingTop = parseFloat(rootStyle?.paddingTop || '') || 0;
  const rootPaddingBottom = parseFloat(rootStyle?.paddingBottom || '') || 0;
  const rootPaddingHeight = (rootPaddingTop + rootPaddingBottom) * rootScale.y;
  const bodyPaddingHeight = (bodyPadding.top + bodyPadding.bottom) * bodyScale.y;
  const viewportHeight = windowRef.innerHeight * bodyScale.y;
  const rootElement = root as HTMLElement | null;
  const rootContentHeight = rootElement
    ? Math.max(rootElement.scrollHeight, rootElement.clientHeight) * rootScale.y -
      rootPaddingHeight
    : 0;
  // Only constrain a root whose border box follows the scaled iframe viewport
  // and whose inner content itself is viewport-relative. This avoids a padding
  // feedback loop without clipping shorter inline content or taller overflow.
  const rootTracksViewport =
    !!rootRect &&
    viewportHeight > 0 &&
    rootRect.height >= viewportHeight - 1 &&
    rootRect.height <= viewportHeight + rootPaddingHeight + bodyPaddingHeight + 1;
  const rootContentTracksViewport = Math.abs(rootContentHeight - viewportHeight) <= 1;
  const viewportFlowHeight = viewportHeight + rootPaddingHeight + bodyPaddingHeight;
  const shouldConstrainViewportHeight =
    measured.height > viewportHeight + 1 &&
    rootTracksViewport &&
    rootContentTracksViewport &&
    measured.height <= viewportFlowHeight + 1 &&
    hasViewportRelativeHeight(rootElement, windowRef, documentRef);
  const dimensions = {
    ...measured,
    height: shouldConstrainViewportHeight ? viewportHeight : measured.height,
  };

  return dimensions;
};

const sendResizeMessage = (
  elements: Set<Element>,
  windowRef: Window,
  documentRef: Document,
  getViewport: (() => ResolvedViewportDimensions | undefined) | undefined,
  mode: 'embed' | 'docs'
): void => {
  const applyEmbedSizingStyles = mode === 'embed';
  if (!elements.size) {
    return;
  }

  if (applyEmbedSizingStyles) {
    injectEmbedSizingStyles(documentRef);
  }
  const dimensions =
    mode === 'docs'
      ? getDocsDimensions(elements, windowRef, documentRef)
      : getDimensions(elements, documentRef, EMBED_MEASUREMENT_POLICY);
  if (applyEmbedSizingStyles) {
    removeEmbedSizingStyles(documentRef);
  }
  const viewport = getViewport?.();

  if (
    dimensions.width === lastDimensions?.width &&
    dimensions.height === lastDimensions?.height &&
    iframeResizeViewportsEqual(viewport, lastDimensions?.viewport)
  ) {
    return;
  }

  const message = JSON.stringify({
    src: windowRef.location.toString(),
    context: IFRAME_RESIZE_CONTEXT,
    width: dimensions.width,
    height: dimensions.height,
    ...(viewport ? { viewport } : {}),
  });
  lastDimensions = { ...dimensions, viewport };

  try {
    if (windowRef.parent !== windowRef) {
      windowRef.parent.postMessage(message, '*');
    }
  } catch {
    // Silently ignore CORS errors — the parent frame is out of our control.
  }
};

const debounce = (callback: () => void): (() => void) & { cancel: () => void } => {
  let rafId: number | null = null;

  const debounced = () => {
    // Coalesce notifications into the first pending frame. Replacing the
    // scheduled frame on every notification can starve measurements when a
    // story updates styles continuously (for example, in an animation loop).
    if (rafId !== null) {
      return;
    }
    rafId = requestAnimationFrame(() => {
      rafId = null;
      callback();
    });
  };

  debounced.cancel = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  return debounced;
};

export type ContentResizeBroadcastOptions = {
  /** Resolve the active viewport for the current story when posting iframe.resize. */
  getViewport?: () => ResolvedViewportDimensions | undefined;
};

export type ContentResizeBroadcast = {
  /** Final measure after freeze; only set when freeze is also active. */
  onContentFrozen?: () => void;
  /** Tear down listeners/observers; for tests and hot reload. */
  cleanup?: () => void;
};

/**
 * When an embedded thumbnail or a Docs story iframe requests content sizing,
 * measure the preview and notify its parent frame via postMessage.
 */
export const setupContentResizeBroadcast = (
  options: ContentResizeBroadcastOptions = {}
): ContentResizeBroadcast => {
  const { getViewport } = options;
  const windowRef = globalThis.window;
  const documentRef = globalThis.document;
  if (!windowRef || !documentRef) {
    return {};
  }

  const isEmbed = shouldEmbed({ search: documentRef.location.search });
  const isDocsResize = !isEmbed && shouldResizeDocs({ search: documentRef.location.search });
  if (!isEmbed && !isDocsResize) {
    return {};
  }

  lastDimensions = null;

  const freezing = shouldFreeze({ search: documentRef.location.search });

  if (freezing) {
    // Review thumbnails draw their own loader in the manager grid.
    injectEmbedUiStyles(documentRef);
  }
  let contentFrozen = false;

  const measureAndSend = () => {
    const elements = getTrackedElements(isDocsResize);
    sendResizeMessage(elements, windowRef, documentRef, getViewport, isEmbed ? 'embed' : 'docs');
  };

  const onParentMessage = (event: MessageEvent) => {
    if (event.source !== windowRef.parent) {
      return;
    }
    try {
      const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      if (parsed?.context === IFRAME_RESIZE_REQUEST_CONTEXT) {
        if (freezing && !contentFrozen) {
          return;
        }
        lastDimensions = null;
        measureAndSend();
      }
    } catch {
      // Ignore malformed parent messages.
    }
  };
  windowRef.addEventListener('message', onParentMessage);
  const cleanups: Array<() => void> = [
    () => windowRef.removeEventListener('message', onParentMessage),
  ];

  if (freezing) {
    // Thumbnail embeds use freeze=finished so the preview can settle before measuring.
    // Measuring earlier (e.g. while a portaled dismiss underlay is mounted) would
    // report the iframe viewport instead of the story chrome.
    return {
      onContentFrozen: () => {
        contentFrozen = true;
        measureAndSend();
      },
      cleanup: () => cleanups.forEach((fn) => fn()),
    };
  }

  const trackedElements = getTrackedElements(isDocsResize);
  const update = () =>
    sendResizeMessage(trackedElements, windowRef, documentRef, getViewport, isEmbed ? 'embed' : 'docs');
  const debouncedUpdate = debounce(update);

  const resizeObserver = new ResizeObserver(debouncedUpdate);
  for (const element of trackedElements) {
    resizeObserver.observe(element);
  }

  const mutationObserver = new MutationObserver(() => {
    debouncedUpdate();

    const updatedElements = getTrackedElements(isDocsResize);
    for (const element of updatedElements) {
      if (!trackedElements.has(element)) {
        resizeObserver.observe(element);
        trackedElements.add(element);
      }
    }
    for (const element of trackedElements) {
      if (!updatedElements.has(element)) {
        resizeObserver.unobserve(element);
        trackedElements.delete(element);
      }
    }
  });
  mutationObserver.observe(documentRef.body, {
    childList: true,
    subtree: true,
    // Docs content can move without changing its size (for example, a fixed
    // element's top/left or a class-driven layout change). Embed thumbnails
    // retain their existing child-list-only observation behavior.
    ...(isDocsResize ? { attributes: true, attributeFilter: ['class', 'style'] } : {}),
  });

  windowRef.addEventListener('resize', debouncedUpdate);
  cleanups.push(
    () => debouncedUpdate.cancel(),
    () => resizeObserver.disconnect(),
    () => mutationObserver.disconnect(),
    () => windowRef.removeEventListener('resize', debouncedUpdate)
  );

  measureAndSend();

  return { cleanup: () => cleanups.forEach((fn) => fn()) };
};
