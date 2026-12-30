import { describe, expect, it } from 'vitest';

import { shouldAutoplay, shouldEmbed, shouldResizeDocs } from './embedMode.ts';

describe('shouldEmbed', () => {
  it('requires embed=true', () => {
    expect(shouldEmbed({ search: '?id=example--story&viewMode=story' })).toBe(false);
    expect(shouldEmbed({ search: '?id=example--story&viewMode=story&embed=true' })).toBe(true);
    expect(shouldEmbed({ search: '?id=example--story&viewMode=story&embed=false' })).toBe(false);
  });
});

describe('shouldAutoplay', () => {
  it('disables play functions in embedded review thumbnails', () => {
    expect(shouldAutoplay({ search: '?id=example--story&viewMode=story' })).toBe(true);
    expect(
      shouldAutoplay({
        search: '?id=example--story&viewMode=story&embed=true&freeze=finished',
      })
    ).toBe(false);
  });
});

describe('shouldResizeDocs', () => {
  it('enables docs iframe resizing without changing story autoplay behavior', () => {
    const search = '?id=example--story&viewMode=story&docsResize=true';

    expect(shouldResizeDocs({ search })).toBe(true);
    expect(shouldEmbed({ search })).toBe(false);
    expect(shouldAutoplay({ search })).toBe(true);
  });

  it('does not enable docs resizing for ordinary stories', () => {
    expect(shouldResizeDocs({ search: '?id=example--story&viewMode=story' })).toBe(false);
  });
});
