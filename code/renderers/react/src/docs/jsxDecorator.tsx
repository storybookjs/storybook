import type { ReactElement, ReactNode } from 'react';
import React, { createElement, isValidElement } from 'react';

import { logger } from 'storybook/internal/client-logger';
import { SourceType, getDocgenSection } from 'storybook/internal/docs-tools';
import type { PartialStoryFn, StoryContext } from 'storybook/internal/types';

import type { Options } from 'react-element-to-jsx-string';
import type reactElementToJSXStringType from 'react-element-to-jsx-string';
// @ts-expect-error (this is needed, because our bundling prefers the `browser` field, but that yields CJS)
import reactElementToJSXStringRaw from 'react-element-to-jsx-string/dist/esm/index.js';
import { emitTransformCode, useEffect, useRef } from 'storybook/preview-api';

import type { ReactRenderer } from '../types';
import { isForwardRef, isMemo } from './lib/componentTypes';

const reactElementToJSXString = reactElementToJSXStringRaw as typeof reactElementToJSXStringType;

const toPascalCase = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);

/**
 * Converts a React symbol to a React-like displayName
 *
 * Symbols come from here
 * https://github.com/facebook/react/blob/338dddc089d5865761219f02b5175db85c54c489/packages/react-devtools-shared/src/backend/ReactSymbols.js
 *
 * @example
 *
 * ```
 * Symbol(react.suspense) -> React.Suspense
 * Symbol(react.strict_mode) -> React.StrictMode
 * Symbol(react.server_context.defaultValue) -> React.ServerContext.DefaultValue
 * ```
 *
 * @param {Symbol} elementType - The symbol to convert
 * @returns {string | null} A displayName for the Symbol in case elementType is a Symbol; otherwise,
 *   null.
 */
export const getReactSymbolName = (elementType: any): string => {
  const elementName = elementType.$$typeof || elementType;
  const symbolDescription: string = elementName.toString().replace(/^Symbol\((.*)\)$/, '$1');

  const reactComponentName = symbolDescription
    .split('.')
    .map((segment) => {
      // Split segment by underscore to handle cases like 'strict_mode' separately, and PascalCase them
      return segment.split('_').map(toPascalCase).join('');
    })
    .join('.');
  return reactComponentName;
};

// Recursively remove "_owner" property from elements to avoid crash on docs page when passing components as an array prop (#17482)
// Note: It may be better to use this function only in development environment.
function simplifyNodeForStringify(node: ReactNode): ReactNode {
  if (isValidElement(node)) {
    const props = Object.keys(node.props).reduce<{ [key: string]: any }>((acc, cur) => {
      acc[cur] = simplifyNodeForStringify(node.props[cur]);
      return acc;
    }, {});
    return {
      ...node,
      props,
      // @ts-expect-error (this is an internal or removed api)
      _owner: null,
    };
  }
  if (Array.isArray(node)) {
    return node.map(simplifyNodeForStringify);
  }
  return node;
}

type JSXOptions = Options & {
  /** How many wrappers to skip when rendering the jsx */
  skip?: number;
  /** Whether to show the function in the jsx tab */
  showFunctions?: boolean;
  /** Whether to format HTML or Vue markup */
  enableBeautify?: boolean;
  /** Override the display name used for a component */
  displayName?: string | Options['displayName'];
  /** The meta's `component`. Used to recover names for subcomponents attached as parent properties */
  parentComponent?: any;
};

/** Apply the users parameters and render the jsx for a story */
export const renderJsx = (code: React.ReactElement, options?: JSXOptions) => {
  if (typeof code === 'undefined') {
    logger.warn('Too many skip or undefined component');
    return null;
  }

  let renderedJSX = code;
  const Type = renderedJSX.type;

  // @ts-expect-error (Converted from ts-ignore)
  for (let i = 0; i < options?.skip; i += 1) {
    if (typeof renderedJSX === 'undefined') {
      logger.warn('Cannot skip undefined element');
      return null;
    }

    if (React.Children.count(renderedJSX) > 1) {
      logger.warn('Trying to skip an array of elements');
      return null;
    }

    if (typeof renderedJSX.props.children === 'undefined') {
      logger.warn('Not enough children to skip elements.');

      if (typeof renderedJSX.type === 'function' && renderedJSX.type.name === '') {
        renderedJSX = <Type {...renderedJSX.props} />;
      }
    } else if (typeof renderedJSX.props.children === 'function') {
      renderedJSX = renderedJSX.props.children();
    } else {
      renderedJSX = renderedJSX.props.children;
    }
  }

  let displayNameDefaults;

  if (typeof options?.displayName === 'string') {
    displayNameDefaults = { showFunctions: true, displayName: () => options.displayName };
    /**
     * Add `renderedJSX?.type`to handle this case:
     *
     * https://github.com/zhyd1997/storybook/blob/20863a75ba4026d7eba6b288991a2cf091d4dfff/code/renderers/react/template/stories/errors.stories.tsx#L14
     *
     * Or it show the error message when run `yarn build-storybook --quiet`:
     *
     * Cannot read properties of undefined (reading '__docgenInfo').
     */
  } else {
    displayNameDefaults = {
      // To get exotic component names resolving properly
      displayName: (el: any): string => {
        if (el.type.displayName) {
          return el.type.displayName;
        } else if (getDocgenSection(el.type, 'displayName')) {
          return getDocgenSection(el.type, 'displayName');
        } else if (el.type.render?.displayName) {
          return el.type.render.displayName;
        } else if (
          typeof el.type === 'symbol' ||
          (el.type.$$typeof && typeof el.type.$$typeof === 'symbol')
        ) {
          return getReactSymbolName(el.type);
        } else if (el.type.name && el.type.name !== '_default') {
          return el.type.name;
        } else if (typeof el.type === 'function') {
          const parent = options?.parentComponent;
          if (parent) {
            for (const key of Object.keys(parent)) {
              if (/^[A-Z]/.test(key) && (parent as any)[key] === el.type) {
                const parentName = (parent as any).displayName || parent.name || '';
                return parentName ? `${parentName}.${key}` : key;
              }
            }
          }
          return 'No Display Name';
        } else if (isForwardRef(el.type)) {
          return el.type.render.name;
        } else if (isMemo(el.type)) {
          return el.type.type.name;
        } else {
          return el.type;
        }
      },
    };
  }

  const filterDefaults = {
    filterProps: (value: any, key: string): boolean => value !== undefined,
  };

  const opts = {
    ...displayNameDefaults,
    ...filterDefaults,
    ...options,
  };

  const result = React.Children.map(code, (c) => {
    // @ts-expect-error FIXME: workaround react-element-to-jsx-string
    const child = typeof c === 'number' ? c.toString() : c;
    const toJSXString =
      typeof reactElementToJSXString === 'function'
        ? reactElementToJSXString
        : // @ts-expect-error (Converted from ts-ignore)
          reactElementToJSXString.default;
    let string: string = toJSXString(simplifyNodeForStringify(child), opts as Options);

    if (string.indexOf('&quot;') > -1) {
      const matches = string.match(/\S+=\\"([^"]*)\\"/g);
      if (matches) {
        matches.forEach((match) => {
          string = string.replace(match, match.replace(/&quot;/g, "'"));
        });
      }
    }

    return string;
  }).join('\n');

  return result.replace(/function\s+noRefCheck\(\)\s*\{\}/g, '() => {}');
};

const defaultOpts = {
  skip: 0,
  showFunctions: false,
  enableBeautify: true,
  showDefaultProps: false,
};

export const skipJsxRender = (context: StoryContext<ReactRenderer>) => {
  const sourceParams = context?.parameters.docs?.source;
  const isArgsStory = context?.parameters.__isArgsStory;

  // Portable stories (vitest, playwright/jest portable) have no Source doc block consuming the
  // emitted snippet, so serializing the story to a JSX string is pure overhead. Skip it.
  if (context?.parameters.__isPortableStory) {
    return true;
  }

  // always render if the user forces it
  if (sourceParams?.type === SourceType.DYNAMIC) {
    return false;
  }

  // never render if the user is forcing the block to render code, or
  // if the user provides code, or if it's not an args story.
  return !isArgsStory || sourceParams?.code || sourceParams?.type === SourceType.CODE;
};

const isMdx = (node: any) => node.type?.displayName === 'MDXCreateElement' && !!node.props?.mdxType;

const mdxToJsx = (node: any) => {
  if (!isMdx(node)) {
    return node;
  }
  const { mdxType, originalType, children, ...rest } = node.props;
  let jsxChildren = [] as ReactElement[];
  if (children) {
    const array = Array.isArray(children) ? children : [children];
    jsxChildren = array.map(mdxToJsx);
  }
  return createElement(originalType, rest, ...jsxChildren);
};

export const jsxDecorator = (
  storyFn: PartialStoryFn<ReactRenderer>,
  context: StoryContext<ReactRenderer>
) => {
  const jsx = useRef<undefined | string>(undefined);
  const story = storyFn();

  const skip = skipJsxRender(context);

  useEffect(() => {
    // A transform can return something else for the same code, such as when a global changes.
    if (context?.parameters.docs?.source?.transform) {
      jsx.current = undefined;
    }
    if (skip) {
      return;
    }

    // Capturing the JSX source re-invokes the story function and walks the
    // rendered tree to serialize it. That work is only needed when a snippet
    // is actually consumed, so it's deferred into the effect behind the `skip`
    // guard — otherwise every commit (state changes, scrolling, animation
    // frames) pays for a second story invocation and a full tree walk even
    // when no source is rendered.
    const options = {
      ...defaultOpts,
      ...(context?.parameters.jsx || {}),
      parentComponent: context?.component,
    } as Required<JSXOptions>;

    const storyJsx = context.originalStoryFn(context.args, context);
    const sourceJsx = mdxToJsx(storyJsx);

    const rendered = renderJsx(sourceJsx, options);
    if (rendered && jsx.current !== rendered) {
      emitTransformCode(rendered, context);
      jsx.current = rendered;
    }
  });

  return story;
};
