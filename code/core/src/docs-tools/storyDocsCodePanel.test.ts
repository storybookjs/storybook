import { SourceType } from './shared.ts';
import { shouldSkipStoryDocsEmit } from './storyDocsCodePanel.ts';

import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('storyDocsCodePanel', () => {
  beforeEach(() => {
    vi.stubGlobal('FEATURES', { docgenServer: true });
  });

  describe('shouldSkipStoryDocsEmit', () => {
    it('leaves a story to the service, whether it takes args or not', () => {
      expect(shouldSkipStoryDocsEmit({})).toBe(false);
    });

    it.each([
      { docs: { source: { code: '<button>Example</button>' } } },
      { docs: { source: { type: SourceType.CODE } } },
    ])('skips a story whose author chose its code: %j', (parameters) => {
      expect(shouldSkipStoryDocsEmit(parameters)).toBe(true);
    });

    it('skips portable stories even when the source would otherwise render dynamically', () => {
      expect(
        shouldSkipStoryDocsEmit({
          __isPortableStory: true,
          docs: { source: { type: SourceType.DYNAMIC } },
        })
      ).toBe(true);
    });
  });
});
