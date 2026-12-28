import { describe, expect, it, vi } from 'vitest';

import { convertToFilePath, testStory } from './test-utils.ts';

const { composeStoryMock, runStoryMock } = vi.hoisted(() => ({
  composeStoryMock: vi.fn(),
  runStoryMock: vi.fn(),
}));

vi.mock('storybook/preview-api', () => ({
  composeStory: composeStoryMock,
  getCsfFactoryAnnotations: vi.fn(() => ({ meta: {}, story: {} })),
}));

vi.mock('storybook/internal/csf', () => ({
  isStory: vi.fn(() => false),
  getStoryChildren: vi.fn(() => []),
}));

vi.mock('./viewports.ts', () => ({
  setViewport: vi.fn(async () => {}),
}));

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

describe('testStory', () => {
  const createContext = () => ({
    task: { meta: {} },
    skip: vi.fn(),
  });

  const createTest = () =>
    testStory({
      exportName: 'Primary',
      story: {} as never,
      meta: {} as never,
      skipTags: [],
      storyId: 'button--primary',
    });

  it('clears context.story after the story run finishes', async () => {
    const reports = [{ status: 'passed' }];
    composeStoryMock.mockReturnValue({
      parameters: {},
      globals: {},
      tags: [],
      run: runStoryMock.mockResolvedValue(undefined),
      reporting: { reports },
    });
    const run = createTest();
    const context = createContext();

    await run(context as never);

    expect(runStoryMock).toHaveBeenCalledWith(undefined);
    expect(context.task.meta).toMatchObject({ storyId: 'button--primary', reports });
    expect('story' in context).toBe(false);
  });

  it('clears context.story when the story run throws', async () => {
    composeStoryMock.mockReturnValue({
      parameters: {},
      globals: {},
      tags: [],
      run: runStoryMock.mockRejectedValue(new Error('story failed')),
      reporting: { reports: [] },
    });
    const run = createTest();
    const context = createContext();

    await expect(run(context as never)).rejects.toThrow('story failed');

    expect('story' in context).toBe(false);
  });
});
