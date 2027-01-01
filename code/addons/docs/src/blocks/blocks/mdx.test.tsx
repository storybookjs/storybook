// @vitest-environment happy-dom
import React from 'react';

import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NAVIGATE_URL } from 'storybook/internal/core-events';
import type { DocsContextProps } from 'storybook/internal/types';

import { ThemeProvider, convert, themes } from 'storybook/theming/emotion';

import { DocsContext } from './DocsContext.ts';
import { Markdown } from './Markdown.tsx';

const clickLink = (href: string) => {
  const emit = vi.fn();
  render(
    <ThemeProvider theme={convert(themes.light)}>
      <DocsContext.Provider value={{ channel: { emit } } as unknown as DocsContextProps}>
        <Markdown>{`[link](${href})`}</Markdown>
      </DocsContext.Provider>
    </ThemeProvider>
  );
  const link = screen.getByRole('link', { name: 'link' });
  const click = createEvent.click(link);
  fireEvent(link, click);

  return { link, emit, handledByBrowser: !click.defaultPrevented };
};

afterEach(() => cleanup());

describe('AnchorMdx', () => {
  it.each([
    'mailto:docs@example.com',
    'tel:+15551234567',
    'vscode://file/src/Button.tsx',
    'HTTPS://example.com',
  ])('leaves %s to the browser', (href) => {
    const { link, emit, handledByBrowser } = clickLink(href);

    expect(link.getAttribute('href')).toBe(href);
    expect(handledByBrowser).toBe(true);
    expect(emit).not.toHaveBeenCalled();
  });

  it.each([
    ['?path=/docs/button--docs', '?path=/docs/button--docs'],
    ['/docs/button--docs', './?path=/docs/button--docs'],
    [
      './?path=/story/button--primary&args=label:Hi',
      './?path=/story/button--primary&args=label:Hi',
    ],
  ])('navigates to %s inside Storybook', (href, url) => {
    const { emit, handledByBrowser } = clickLink(href);

    expect(handledByBrowser).toBe(false);
    expect(emit).toHaveBeenCalledExactlyOnceWith(NAVIGATE_URL, url);
  });
});
