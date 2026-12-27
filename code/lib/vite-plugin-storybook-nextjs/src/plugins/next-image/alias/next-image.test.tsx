import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, onTestFinished, vi } from 'vitest';

import { ImageContext } from './image-context.tsx';
import NextImage from './next-image.tsx';
import NextLegacyImage from './next-legacy-image.tsx';

vi.mock('sb-original/default-loader', () => import('./image-default-loader.tsx'));
vi.mock('sb-original/image-context', () => import('./image-context.tsx'));

// Keep these as unit tests: a story renders with a single aliased React, so it would also pass if the
// mocks imported Next's compiled React directly.
it('renders next/image with the React instance used by the renderer', () => {
  const html = renderToStaticMarkup(
    <NextImage alt="Storybook" src="/picture.png" width={32} height={32} unoptimized />
  );

  expect(html).toContain('alt="Storybook"');
});

it('renders next/legacy/image with the React instance used by the renderer', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());

  const html = renderToStaticMarkup(
    <NextLegacyImage alt="Storybook" src="/picture.png" width={32} height={32} unoptimized />
  );

  expect(html).toContain('alt="Storybook"');
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/next\/legacy\/image.*deprecated/));
});

it('reads image parameters from the context provider', () => {
  const html = renderToStaticMarkup(
    <ImageContext.Provider value={{ className: 'from-context' }}>
      <NextImage alt="Storybook" src="/picture.png" width={32} height={32} unoptimized />
    </ImageContext.Provider>
  );

  expect(html).toContain('class="from-context"');
});
