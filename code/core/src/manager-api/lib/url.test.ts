import { describe, expect, it } from 'vitest';

import { buildArgsParam, queryFromLocation } from 'storybook/internal/router';

import { buildNavigationUrl } from './url.ts';

describe('buildNavigationUrl', () => {
  it('builds a plain path with no custom params', () => {
    expect(buildNavigationUrl('/story/button--primary')).toBe('/story/button--primary');
  });

  it('appends custom params sorted alphabetically', () => {
    expect(buildNavigationUrl('/story/button--primary', { foo: 'a', bar: 'b' })).toBe(
      '/story/button--primary&bar=b&foo=a'
    );
  });

  it('omits null and undefined values', () => {
    expect(
      buildNavigationUrl('/story/button--primary', { keep: 'yes', drop: null, gone: undefined })
    ).toBe('/story/button--primary&keep=yes');
  });

  it('omits the path key', () => {
    expect(buildNavigationUrl('/story/button--primary', { path: '/ignored', custom: 'val' })).toBe(
      '/story/button--primary&custom=val'
    );
  });

  it.each(['a&b#c', 'foo#bar', 'a%26b', 'a+b', 'one;two', ''])(
    'preserves decoded custom parameter %s through navigation',
    (custom) => {
      const initial = new URL('http://localhost:6006/?path=/story/button--primary');
      initial.searchParams.set('custom', custom);
      const decoded = queryFromLocation(initial);
      const result = buildNavigationUrl('/story/button--docs', decoded);
      const navigated = new URL(`?path=${result}`, initial);
      expect(queryFromLocation(navigated)).toEqual({ path: '/story/button--docs', custom });
      expect(navigated.hash).toBe('');
    }
  );

  it('leaves the existing args and globals serialization untouched', () => {
    const args = buildArgsParam(
      {},
      { date: new Date('2024-01-02T03:04:05.000Z'), name: 'two words', list: [1, 2] }
    );
    const globals = buildArgsParam({}, { theme: 'dark mode' });
    expect(args).toContain('+');
    const result = buildNavigationUrl('/story/button--primary', { args, globals, custom: 'a&b' });
    expect(result).toBe(`/story/button--primary&args=${args}&custom=a%26b&globals=${globals}`);
  });
});
