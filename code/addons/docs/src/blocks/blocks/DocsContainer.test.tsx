// @vitest-environment happy-dom
// The Storybook Vitest project excludes `blocks/**`, so the docs blocks are covered here.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import React from 'react';

import type { DocsContextProps } from 'storybook/internal/types';

import { DocsContainer } from './DocsContainer.tsx';
import { Heading } from './Heading.tsx';
import { Subheading } from './Subheading.tsx';

afterEach(() => cleanup());

const docsContext = {
  resolveOf: () => {
    throw new Error('unattached docs');
  },
  projectAnnotations: { parameters: { docs: {} } },
  channel: {
    on: () => undefined,
    off: () => undefined,
  },
} as unknown as DocsContextProps;

const headingIds = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('h2, h3')).map((heading) => heading.id);

const DocsHeadings = () => (
  <DocsContainer context={docsContext}>
    <Heading>Button</Heading>
    <Heading>Button</Heading>
    <Subheading>Args</Subheading>
  </DocsContainer>
);

describe('DocsContainer', () => {
  it('gives headings unique anchors on first render', () => {
    const { container } = render(<DocsHeadings />);

    expect(headingIds(container)).toEqual(['button', 'button-1', 'args']);
  });

  it('reuses the same heading anchors after the container re-renders', () => {
    const { container, rerender } = render(<DocsHeadings />);

    expect(headingIds(container)).toEqual(['button', 'button-1', 'args']);

    rerender(<DocsHeadings />);

    expect(headingIds(container)).toEqual(['button', 'button-1', 'args']);
  });
});
