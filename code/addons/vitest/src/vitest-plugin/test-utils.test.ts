import { describe, expect, it, vi } from 'vitest';

import { convertToFilePath, testStory } from './test-utils.ts';

describe('convertToFilePath', () => {
  it('strips file:// prefix on Unix paths', () => {
    expect(convertToFilePath('file:///usr/project/Button.stories.tsx')).toBe(
      '/usr/project/Button.stories.tsx'
    );
  });

  it('strips file:// prefix and leading slash on Windows paths', () => {
    expect(convertToFilePath('file:///C:/project/Button.stories.tsx')).toBe(
      'C:/project/Button.stories.tsx'
    );
  });

  it('decodes %20 to space', () => {
    expect(convertToFilePath('file:///C:/my%20folder/Button.stories.tsx')).toBe(
      'C:/my folder/Button.stories.tsx'
    );
  });

  it('decodes Korean characters', () => {
    expect(
      convertToFilePath('file:///C:/%ED%95%9C%EA%B8%80%ED%8F%B4%EB%8D%94/Button.stories.tsx')
    ).toBe('C:/한글폴더/Button.stories.tsx');
  });

  it('decodes accented characters (Windows)', () => {
    expect(convertToFilePath('file:///C:/caf%C3%A9/Button.stories.tsx')).toBe(
      'C:/café/Button.stories.tsx'
    );
  });

  it('decodes accented characters (Unix)', () => {
    expect(convertToFilePath('file:///usr/t%C3%A9st/Button.stories.tsx')).toBe(
      '/usr/tést/Button.stories.tsx'
    );
  });

  it('does not throw on malformed percent sequence', () => {
    expect(() => convertToFilePath('file:///C:/bad%ZZpath/Button.stories.tsx')).not.toThrow();
    expect(convertToFilePath('file:///C:/bad%ZZpath/Button.stories.tsx')).toBe(
      'C:/bad%ZZpath/Button.stories.tsx'
    );
  });
});

// Vitest keeps each test's context until its file finishes; a composed story
// left on it pins the story's unmounted DOM (#38373).
const composedStory = {
  run: vi.fn(async () => {}),
  reporting: { reports: [] },
  parameters: {},
  globals: {},
  tags: [],
};

vi.mock('vitest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vitest')>();
  return { ...actual, inject: () => undefined };
});

vi.mock('storybook/preview-api', () => ({
  composeStory: () => composedStory,
  getCsfFactoryAnnotations: () => ({}),
}));

vi.mock('./compose-initial-globals.ts', () => ({
  composeInitialGlobals: () => ({}),
}));

vi.mock('./viewports.ts', () => ({
  setViewport: async () => {},
}));

describe('testStory', () => {
  it('clears context.story once the story has run', async () => {
    const run = testStory({
      exportName: 'Default',
      story: composedStory as any,
      meta: {},
      skipTags: [],
      storyId: 'story--default',
    });

    const context: any = { task: { meta: {} } };
    await run(context);

    expect(composedStory.run).toHaveBeenCalled();
    expect(context.story).toBeUndefined();
  });
});
