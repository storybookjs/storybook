import { describe, expect, it } from 'vitest';

import {
  combineTags,
  isExportStory,
  isValidPreviewPath,
  storyNameFromExport,
  titleToPath,
  toId,
} from './index.ts';

describe('toId', () => {
  const testCases: [string, string, string | undefined, string][] = [
    // name, kind, story, output
    ['handles simple cases', 'kind', 'story', 'kind--story'],
    ['handles kind without story', 'kind', undefined, 'kind'],
    ['handles basic substitution', 'a b$c?d😀e', '1-2:3', 'a-b-c-d😀e--1-2-3'],
    ['handles runs of non-url chars', 'a?&*b', 'story', 'a-b--story'],
    ['removes non-url chars from start and end', '?ab-', 'story', 'ab--story'],
    ['downcases', 'KIND', 'STORY', 'kind--story'],
    ['non-latin', 'Кнопки', 'нормальный', 'кнопки--нормальный'],
    ['korean', 'kind', '바보 (babo)', 'kind--바보-babo'],
    ['all punctuation', 'kind', 'unicorns,’–—―′¿`"<>()!.!!!{}[]%^&$*#&', 'kind--unicorns'],
  ];

  testCases.forEach(([name, kind, story, output]) => {
    it(name, () => {
      expect(toId(kind, story)).toBe(output);
    });
  });

  it('does not allow kind with *no* url chars', () => {
    expect(() => toId('?', 'asdf')).toThrow(
      `Invalid kind '?', must include alphanumeric characters`
    );
  });

  it('does not allow empty kind', () => {
    expect(() => toId('', 'asdf')).toThrow(`Invalid kind '', must include alphanumeric characters`);
  });

  it('does not allow story with *no* url chars', () => {
    expect(() => toId('kind', '?')).toThrow(
      `Invalid name '?', must include alphanumeric characters`
    );
  });

  it('allows empty story', () => {
    expect(() => toId('kind', '')).not.toThrow();
  });
});

describe('storyNameFromExport', () => {
  it('should format CSF exports with sensible defaults', () => {
    const testCases = {
      name: 'Name',
      someName: 'Some Name',
      someNAME: 'Some NAME',
      some_custom_NAME: 'Some Custom NAME',
      someName1234: 'Some Name 1234',
      someName1_2_3_4: 'Some Name 1 2 3 4',
    };
    Object.entries(testCases).forEach(([key, val]) => expect(storyNameFromExport(key)).toBe(val));
  });
});

describe('isExportStory', () => {
  it('should exclude __esModule', () => {
    expect(isExportStory('__esModule', {})).toBeFalsy();
  });

  it('should exclude __moduleScope', () => {
    expect(isExportStory('__moduleScope', {})).toBeFalsy();
    expect(isExportStory('__moduleScope', { includeStories: /.*/ })).toBeFalsy();
  });

  it('should include all stories when there are no filters', () => {
    expect(isExportStory('a', {})).toBeTruthy();
  });

  it('should filter stories by arrays', () => {
    expect(isExportStory('a', { includeStories: ['a'] })).toBeTruthy();
    expect(isExportStory('a', { includeStories: [] })).toBeFalsy();
    expect(isExportStory('a', { includeStories: ['b'] })).toBeFalsy();

    expect(isExportStory('a', { excludeStories: ['a'] })).toBeFalsy();
    expect(isExportStory('a', { excludeStories: [] })).toBeTruthy();
    expect(isExportStory('a', { excludeStories: ['b'] })).toBeTruthy();

    expect(isExportStory('a', { includeStories: ['a'], excludeStories: ['a'] })).toBeFalsy();
    expect(isExportStory('a', { includeStories: [], excludeStories: [] })).toBeFalsy();
    expect(isExportStory('a', { includeStories: ['a'], excludeStories: ['b'] })).toBeTruthy();
  });

  it('should filter stories by regex', () => {
    expect(isExportStory('a', { includeStories: /a/ })).toBeTruthy();
    expect(isExportStory('a', { includeStories: /.*/ })).toBeTruthy();
    expect(isExportStory('a', { includeStories: /b/ })).toBeFalsy();

    expect(isExportStory('a', { excludeStories: /a/ })).toBeFalsy();
    expect(isExportStory('a', { excludeStories: /.*/ })).toBeFalsy();
    expect(isExportStory('a', { excludeStories: /b/ })).toBeTruthy();

    expect(isExportStory('a', { includeStories: /a/, excludeStories: ['a'] })).toBeFalsy();
    expect(isExportStory('a', { includeStories: /.*/, excludeStories: /.*/ })).toBeFalsy();
    expect(isExportStory('a', { includeStories: /a/, excludeStories: /b/ })).toBeTruthy();
  });
});

describe('combineTags', () => {
  it.each([
    [[], []],
    [
      ['a', 'b'],
      ['a', 'b'],
    ],
    [
      ['a', 'b', 'b'],
      ['a', 'b'],
    ],
    [['a', 'b', '!b'], ['a']],
    [['b', '!b', 'b'], ['b']],
    [
      ['a', '', 'b'],
      ['a', 'b'],
    ],
    [['a', ' ', '\t'], ['a']],
    [['', '!'], []],
  ])('combineTags(%o) -> %o', (tags, expected) => {
    expect(combineTags(...tags)).toEqual(expected);
  });
});

describe('isValidPreviewPath', () => {
  it.each([
    ['#.storybook/preview', true],
    ['../../.storybook/preview', true],
    ['/path/to/.storybook/preview', true],
    ['./preview', true],
    ['./preview.ts', true],
    ['./preview.tsx', true],
    ['./preview.js', true],
    ['./preview.jsx', true],
    ['./preview.mjs', true],
    ['foo', false],
    ['#.storybook/bad-preview', false],
    ['preview', false],
  ])('isValidPreviewPath("%s") === %s', (path, expected) => {
    expect(isValidPreviewPath(path)).toBe(expected);
  });
});

describe('titleToPath', () => {
  it.each<[string, { name: string; id: string }[]]>([
    [
      'Components/Button',
      [
        { name: 'Components', id: 'components' },
        { name: 'Button', id: 'components-button' },
      ],
    ],
    [
      'Components\t / \tButton',
      [
        { name: 'Components', id: 'components' },
        { name: 'Button', id: 'components-button' },
      ],
    ],
    [
      'Components/Button\t',
      [
        { name: 'Components', id: 'components' },
        { name: 'Button', id: 'components-button' },
      ],
    ],
    [
      'Design System/Actions/Button',
      [
        { name: 'Design System', id: 'design-system' },
        { name: 'Actions', id: 'design-system-actions' },
        { name: 'Button', id: 'design-system-actions-button' },
      ],
    ],
  ])('builds the title path for %j', (title, expected) => {
    expect(titleToPath(title)).toEqual(expected);
  });

  it.each(['', 'Components/', 'Components//Button'])('rejects an empty segment in %j', (title) => {
    expect(() => titleToPath(title)).toThrow(`Invalid title ${title} ending in slash.`);
  });

  it('rejects a segment that produces the same ID as its parent', () => {
    expect(() => titleToPath('Components/---')).toThrow(
      "Invalid part '---', leading to id === parentId ('components')"
    );
  });
});
