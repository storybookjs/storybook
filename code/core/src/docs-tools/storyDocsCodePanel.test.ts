import { SourceType } from './shared.ts';
import { shouldSkipStoryDocsEmit, shouldWaitForServiceSnippet } from './storyDocsCodePanel.ts';

import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('storyDocsCodePanel', () => {
  beforeEach(() => {
    vi.stubGlobal('FEATURES', { docgenServer: true });
  });

  describe('shouldSkipStoryDocsEmit', () => {
    it('emits for a story, whether it takes args or not', () => {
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

  describe('shouldWaitForServiceSnippet', () => {
    it('is false when docgenServer is disabled', () => {
      vi.stubGlobal('FEATURES', { docgenServer: false });
      expect(shouldWaitForServiceSnippet(undefined, false)).toBe(false);
    });

    it('waits while the story is not prepared yet (emit decision unknown)', () => {
      expect(shouldWaitForServiceSnippet(undefined, false)).toBe(true);
    });

    it('waits for prepared stories that will receive a snippet', () => {
      expect(shouldWaitForServiceSnippet({}, true)).toBe(true);
    });

    it('does not wait for prepared stories that skip the service snippet', () => {
      expect(
        shouldWaitForServiceSnippet({ docs: { source: { type: SourceType.CODE } } }, true)
      ).toBe(false);
    });
  });
});
