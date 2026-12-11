import { expect as vitestExpect } from 'vitest';
import { matchers } from 'storybook/internal/test/jest-dom';

export * from 'storybook/internal/test/spy';
export * from 'storybook/internal/test/dom';
export * from 'storybook/internal/test/user-event';

const JEST_DOM_REGISTERED = Symbol.for('storybook.vitest.jestDomRegistered');

if (!(vitestExpect as unknown as Record<symbol, boolean>)[JEST_DOM_REGISTERED]) {
  (vitestExpect as unknown as Record<symbol, boolean>)[JEST_DOM_REGISTERED] = true;
  vitestExpect.extend(matchers);
}

export const expect = vitestExpect;

export const sb = {
  mock: () => {
    // noop
  },
};
