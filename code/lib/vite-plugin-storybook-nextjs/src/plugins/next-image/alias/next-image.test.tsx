import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { ImageContext } from './image-context.tsx';
import NextImage from './next-image.tsx';
import NextLegacyImage from './next-legacy-image.tsx';

vi.mock('sb-original/default-loader', () => import('./image-default-loader.tsx'));
vi.mock('sb-original/image-context', () => import('./image-context.tsx'));

it.each([
  ['next/image', NextImage],
  ['next/legacy/image', NextLegacyImage],
] as const)('renders %s with the React instance used by the renderer', (_, Image) => {
  if (Image === NextLegacyImage) {
    vi.spyOn(console, 'warn').mockImplementationOnce((message) => {
      expect(message).toMatch(/next\/legacy\/image.*deprecated/);
    });
  }

  const html = renderToStaticMarkup(
    <Image alt="Storybook" src="/picture.png" width={32} height={32} unoptimized />
  );

  expect(html).toContain('alt="Storybook"');
});

it('reads image parameters from the context provider', () => {
  const html = renderToStaticMarkup(
    <ImageContext.Provider value={{ className: 'from-context' }}>
      <NextImage alt="Storybook" src="/picture.png" width={32} height={32} unoptimized />
    </ImageContext.Provider>
  );

  expect(html).toContain('class="from-context"');
});
