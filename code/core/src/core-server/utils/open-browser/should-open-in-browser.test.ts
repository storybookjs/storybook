import { describe, expect, it } from 'vitest';

import { shouldOpenInBrowser } from './should-open-in-browser.ts';

describe('shouldOpenInBrowser', () => {
  it('opens the browser when explicitly requested in CI mode', () => {
    expect(shouldOpenInBrowser({ ci: true, open: true, smokeTest: false }, true)).toBe(true);
  });

  it('does not open the browser by default in CI mode', () => {
    expect(shouldOpenInBrowser({ ci: true, open: false, smokeTest: false }, true)).toBe(false);
  });

  it('does not open the browser for smoke tests or without a story index generator', () => {
    expect(shouldOpenInBrowser({ open: true, smokeTest: true }, true)).toBe(false);
    expect(shouldOpenInBrowser({ open: true, smokeTest: false }, false)).toBe(false);
  });
});
