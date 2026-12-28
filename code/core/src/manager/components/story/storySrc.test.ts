import { describe, expect, it, vi } from 'vitest';

import { getStorySrc } from './storySrc.ts';

type HrefOptions = {
  queryParams?: { args?: string; globals?: string };
  refId?: string;
  embed?: boolean;
  freeze?: boolean;
  inheritArgs?: boolean;
  inheritGlobals?: boolean;
};

// Builds the preview href the way manager-api/modules/url.ts does: no globals for a ref.
const createApi = () => {
  const getStoryHrefs = vi.fn((id: string, options: HrefOptions = {}) => {
    const { queryParams = {}, refId, embed, freeze } = options;
    const base = refId ? `https://${refId}.example/iframe.html` : 'iframe.html';
    return {
      managerHref: '',
      previewHref: [
        `${base}?id=${id}&viewMode=story`,
        refId ? `&refId=${refId}` : '',
        queryParams.args ? `&args=${queryParams.args}` : '',
        !refId && queryParams.globals ? `&globals=${queryParams.globals}` : '',
        embed ? '&embed=true' : '',
        freeze ? '&freeze=finished' : '',
      ].join(''),
    };
  });
  return { getStoryHrefs };
};

describe('getStorySrc', () => {
  it('boots a live story with its args and its own globals', () => {
    const api = createApi();

    const src = getStorySrc(api, 'a--b', 'live', {
      args: { label: 'Hi' },
      globals: { theme: 'dark' },
    });

    expect(src).toBe('iframe.html?id=a--b&viewMode=story&args=label:Hi&globals=theme:dark');
    expect(api.getStoryHrefs).toHaveBeenCalledExactlyOnceWith('a--b', {
      inheritArgs: false,
      inheritGlobals: false,
      queryParams: { args: 'label:Hi', globals: 'theme:dark' },
    });
  });

  it('leaves the toolbar globals to the href when the story has none of its own', () => {
    const api = createApi();

    expect(getStorySrc(api, 'a--b', 'live')).toBe('iframe.html?id=a--b&viewMode=story');
    expect(api.getStoryHrefs).toHaveBeenCalledExactlyOnceWith('a--b', {
      inheritArgs: false,
      queryParams: {},
    });
  });

  it('freezes and embeds a static story', () => {
    expect(getStorySrc(createApi(), 'a--b', 'static', { args: { label: 'Hi' } })).toBe(
      'iframe.html?id=a--b&viewMode=story&args=label:Hi&embed=true&freeze=finished'
    );
  });

  it('gives a static story of a composed Storybook its own globals', () => {
    const src = getStorySrc(createApi(), 'a--b', 'static', {
      globals: { theme: 'dark' },
      refId: 'docs',
    });

    expect(src).toBe(
      'https://docs.example/iframe.html?id=a--b&viewMode=story&refId=docs&embed=true&freeze=finished&globals=theme:dark'
    );
  });

  it('gives a live story of a composed Storybook its own globals too', () => {
    const src = getStorySrc(createApi(), 'a--b', 'live', {
      globals: { theme: 'dark' },
      refId: 'docs',
    });

    expect(src).toBe(
      'https://docs.example/iframe.html?id=a--b&viewMode=story&refId=docs&globals=theme:dark'
    );
  });

  it('adds no globals to a composed Storybook when the story has none or empty ones', () => {
    const api = createApi();

    expect(getStorySrc(api, 'a--b', 'static', { refId: 'docs' })).not.toContain('globals');
    expect(getStorySrc(api, 'a--b', 'static', { refId: 'docs', globals: {} })).not.toContain(
      'globals'
    );
  });
});
