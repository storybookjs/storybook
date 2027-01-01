import { expect, it } from 'vitest';

import { summarizeStats } from './summarizeStats.ts';

it('should summarize stats', () => {
  const stats = [
    { play: true, render: true, storyFn: false, tags: true, userTags: true },
    { play: true, render: false, storyFn: false, tags: true, userTags: false },
    { play: false, render: false, storyFn: false, tags: false, userTags: false },
  ];
  const result = summarizeStats(stats);
  expect(result).toMatchInlineSnapshot(`
    {
      "play": 2,
      "render": 1,
      "storyFn": 0,
      "tags": 2,
      "userTags": 1,
    }
  `);
});
