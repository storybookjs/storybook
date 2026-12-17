import { describe, expect, it } from 'vitest';

import { getPlayTurnToken, isPreviewInstanceWindow } from './preview-instance.ts';

const createWindow = (name: string, isEmbedded = true) => {
  const top = { name: 'top' } as Window;
  const frame = { name, parent: isEmbedded ? top : undefined } as unknown as Window;
  return isEmbedded ? frame : Object.assign(frame, { parent: frame });
};

describe('isPreviewInstanceWindow', () => {
  it('knows an embedded window by the name of its iframe', () => {
    expect(isPreviewInstanceWindow(createWindow('storybook-instance-4'))).toBe(true);
  });

  it('is false for the main preview, a ref preview and an unnamed iframe', () => {
    expect(isPreviewInstanceWindow(createWindow('storybook-preview-iframe'))).toBe(false);
    expect(isPreviewInstanceWindow(createWindow('storybook-ref-docs'))).toBe(false);
    expect(isPreviewInstanceWindow(createWindow(''))).toBe(false);
  });

  it('is false for a window that is not embedded, whatever its name', () => {
    expect(isPreviewInstanceWindow(createWindow('storybook-instance-4', false))).toBe(false);
  });

  it('is false when the window cannot be read', () => {
    const unreadable = new Proxy({} as Window, {
      get: () => {
        throw new Error('cross-origin');
      },
    });

    expect(isPreviewInstanceWindow(unreadable)).toBe(false);
  });
});

describe('getPlayTurnToken', () => {
  it.each([['t1'], ['x'.repeat(64)], [0], [7]])('reads the token %j', (token) => {
    expect(getPlayTurnToken({ storyId: 'a--b', token })).toBe(token);
  });

  it.each([
    [undefined],
    [null],
    ['t1'],
    [{}],
    [{ token: '' }],
    [{ token: 'x'.repeat(65) }],
    [{ token: 1.5 }],
    [{ token: Number.POSITIVE_INFINITY }],
    [{ token: 2 ** 53 }],
    [{ token: true }],
    [{ token: ['t1'] }],
  ])('reads no token from %j', (payload) => {
    expect(getPlayTurnToken(payload)).toBeUndefined();
  });
});
