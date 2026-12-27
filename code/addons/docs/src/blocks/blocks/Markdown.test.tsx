// @vitest-environment happy-dom
import React from 'react';

import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeProvider, convert, themes } from 'storybook/theming/emotion';

import { Markdown } from './Markdown';

const renderMarkdown = (markdown: string) =>
  render(
    <ThemeProvider theme={convert(themes.light)}>
      <Markdown>{markdown}</Markdown>
    </ThemeProvider>
  ).container;

describe('Markdown', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['in a sentence', 'Set `size:\nlarge` here.', 'size: large'],
    ['as a whole paragraph', 'Omit it.\n\n`const a = [\n1,\n];`', 'const a = [ 1, ];'],
    ['with Windows line endings', 'Set `size:\r\nlarge` here.', 'size: large'],
  ])('keeps inline code over several lines inline, %s', (_, markdown, code) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const container = renderMarkdown(markdown);

    expect(container.querySelector('p > code')?.textContent).toBe(code);
    expect(container.querySelector('pre, p div')).toBeNull();
    // React reports invalid HTML, such as a <pre> inside a <p>, as an error.
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each([
    ['with a language', '```js\nconst a = 1;\nconst b = 2;\n```'],
    ['without a language', '```\nconst a = 1;\nconst b = 2;\n```'],
    ['by indentation', 'Text.\n\n    const a = 1;\n    const b = 2;'],
  ])('keeps the lines of a code block %s', { timeout: 20_000 }, async (_, markdown) => {
    const container = renderMarkdown(markdown);

    // The syntax highlighter is loaded on demand, which can take a while the first time.
    await waitFor(
      () =>
        expect(container.querySelector('pre pre')?.textContent).toContain(
          'const a = 1;\nconst b = 2;'
        ),
      { timeout: 15_000 }
    );
  });
});
