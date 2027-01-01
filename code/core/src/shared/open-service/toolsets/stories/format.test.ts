import { describe, expect, it } from 'vitest';

import type { ToolsetCtx } from '../../toolset-definition.ts';
import type { ChangedStoriesOutput } from './definition.ts';
import { formatChangedStories } from './format.ts';

type ChangedStory = ChangedStoriesOutput['stories'][number];

const ctx = (agent?: string, transport: ToolsetCtx['transport'] = 'mcp'): ToolsetCtx => ({
  transport,
  getService: (() => undefined) as ToolsetCtx['getService'],
  ...(agent ? { agent } : {}),
});

function storiesOf(
  component: string,
  distance: number | undefined,
  count: number,
  statusValue: ChangedStory['statusValue'] = 'status-value:affected'
): ChangedStory[] {
  return Array.from({ length: count }, (_, position) => ({
    storyId: `${component.toLowerCase()}--state-${position}`,
    statusValue,
    title: component,
    name: `State ${position}`,
    importPath: `./src/${component}.stories.tsx`,
    ...(distance === undefined ? {} : { distance }),
  }));
}

function changed(stories: ChangedStory[]): ChangedStoriesOutput {
  return {
    stories,
    counts: {
      new: stories.filter((story) => story.statusValue === 'status-value:new').length,
      modified: stories.filter((story) => story.statusValue === 'status-value:modified').length,
      affected: stories.filter((story) => story.statusValue === 'status-value:affected').length,
    },
    unreachableFiles: [],
    unreachableFilesTruncated: false,
    pendingFiles: [],
    unindexedStoryFiles: [],
    changedConfigFiles: [],
  };
}

/** Story files spread over five distances, with most of them in the middle. */
function wideChange(filesPerMiddleLayer: number, storiesPerFile: number): ChangedStory[] {
  return [
    ...storiesOf('Badge', 1, storiesPerFile, 'status-value:modified'),
    ...[2, 3, 4].flatMap((distance) =>
      Array.from({ length: filesPerMiddleLayer }, (_, position) =>
        storiesOf(`Panel${distance}x${position}`, distance, storiesPerFile)
      ).flat()
    ),
    ...storiesOf('App', 5, storiesPerFile),
  ];
}

describe('formatChangedStories', () => {
  it('lists every story ID by distance, then by story file, when the agent can read that whole', () => {
    const text = formatChangedStories(
      changed([
        ...storiesOf('App', 3, 1),
        ...storiesOf('Card', undefined, 1),
        ...storiesOf('Badge', 0, 2, 'status-value:new'),
        {
          ...storiesOf('Toolbar', 1, 1, 'status-value:modified')[0],
          storyId: 'toolbar--with-badge',
          name: 'Shows a badge',
        },
      ]),
      ctx()
    );

    expect(text).toContain(
      `Detected 5 changed stories (2 new, 1 modified, 2 related). Grouped by distance from the changed files, then by story file.

## Distance 0, the story file itself changed (1 story file, 2 stories)

Badge (\`./src/Badge.stories.tsx\`, new):
- \`badge--state-0\`
- \`badge--state-1\`

## Distance 1, the story file imports a changed file (1 story file, 1 story)

Toolbar (\`./src/Toolbar.stories.tsx\`, modified):
- \`toolbar--with-badge\`: Shows a badge

## Distance 3, 2 files sit between the story file and a changed file (1 story file, 1 story)

App (\`./src/App.stories.tsx\`):
- \`app--state-0\`

## Distance unknown, no changed file was found to reach the story file (1 story file, 1 story)

Card (\`./src/Card.stories.tsx\`):
- \`card--state-0\`

Next: `
    );
  });

  it('marks each story when the stories of one file differ in status', () => {
    const [first, second] = storiesOf('Badge', 1, 2);

    expect(
      formatChangedStories(
        changed([first, { ...second, statusValue: 'status-value:modified' }]),
        ctx()
      )
    ).toContain(
      `Badge (\`./src/Badge.stories.tsx\`):
- \`badge--state-0\` (related)
- \`badge--state-1\` (modified)`
    );
  });

  it('lists story files without story IDs when the full list is too long for the agent', () => {
    const data = changed(wideChange(3, 40));

    // 440 stories fit the limit of Claude Code and exceed that of GitHub Copilot.
    expect(formatChangedStories(data, ctx('claude'))).toContain('- `panel3x1--state-39`');

    const text = formatChangedStories(data, ctx('copilot'));
    expect(text).toContain(
      'They are in 11 story files, listed here without story IDs because the full list is too long for you to read whole. Choose the story files that belong in the review, then call `stories-changed` again with `storyFiles` set to them for their story IDs.'
    );
    expect(text).toContain(
      `Distance 1, the story file imports a changed file (1 story file, 40 stories):
- \`./src/Badge.stories.tsx\`: Badge (40 stories, modified)

Distance 2, one file sits between the story file and a changed file (3 story files, 120 stories):
- \`./src/Panel2x0.stories.tsx\`: Panel2x0 (40 stories)`
    );
    expect(text).not.toContain('--state-');
    expect(text).toContain('curating the story IDs of the story files you chose');
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
  });

  it('spells the follow-up as a command for the CLI', () => {
    expect(formatChangedStories(changed(wideChange(3, 100)), ctx('copilot', 'cli'))).toContain(
      `then run \`npx storybook tools stories changed --storyFiles '["<story file>"]'\` with them for their story IDs.`
    );
  });

  it('drops the middle distances first when the list of story files is itself too long', () => {
    const text = formatChangedStories(changed(wideChange(60, 1)), ctx('copilot'));

    expect(text).toContain('- `./src/Badge.stories.tsx`: Badge (1 story, modified)');
    expect(text).toContain('- `./src/App.stories.tsx`: App (1 story)');
    // The distances on either side of the middle fit; the middle one stops partway and says where.
    expect(text).toContain('- `./src/Panel2x9.stories.tsx`: Panel2x9 (1 story)');
    expect(text).toContain('- `./src/Panel4x9.stories.tsx`: Panel4x9 (1 story)');
    expect(text).toMatch(
      /Distance 3, 2 files sit between the story file and a changed file \(60 story files, 60 stories\), the first \d+ listed:\n- `\.\/src\/Panel3x0\.stories\.tsx`/
    );
    expect(text).toMatch(
      /\d+ more story files at this distance are not listed\. To list them, call `stories-changed` again with `after` set to `\.\/src\/Panel3x\d+\.stories\.tsx`\./
    );
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
  });

  it('reaches every story file of one distance that is too long, one call after the other', () => {
    const data = changed(
      Array.from({ length: 200 }, (_, position) => storiesOf(`Panel${position}`, 1, 1)).flat()
    );
    const listedIn = (text: string) =>
      [...text.matchAll(/^- `(\.\/src\/Panel\d+\.stories\.tsx)`/gm)].map(([, path]) => path);
    const cursorIn = (text: string) => text.match(/`after` set to `([^`]+)`/)?.[1];

    let text = formatChangedStories(data, ctx('copilot'));
    const listed = listedIn(text);
    expect(listed.length).toBeGreaterThan(0);

    let calls = 0;
    for (let after = cursorIn(text); after !== undefined; after = cursorIn(text)) {
      text = formatChangedStories(data, ctx('copilot'), { after });
      expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
      listed.push(...listedIn(text));
      expect(++calls).toBeLessThan(20);
    }

    expect(new Set(listed).size).toBe(200);
    expect(listed).toHaveLength(200);
  });

  it('says so when `after` is not a changed story file, or is the last one', () => {
    const data = changed(wideChange(3, 40));

    expect(formatChangedStories(data, ctx(), { after: './src/Gone.stories.tsx' })).toContain(
      '`./src/Gone.stories.tsx` is not one of the changed story files. Pass `after` as an earlier result of `stories-changed` gave it.'
    );
    expect(formatChangedStories(data, ctx(), { after: './src/App.stories.tsx' })).toContain(
      'No story file comes after `./src/App.stories.tsx`.'
    );
  });

  it('keeps the git ref in the calls it asks for', () => {
    const data = { ...changed(wideChange(60, 1)), since: 'next' };

    const mcp = formatChangedStories(data, ctx('copilot'));
    expect(mcp).toContain(
      'call `stories-changed` again with `storyFiles` set to them and `since` set to `next` again for their story IDs.'
    );
    expect(mcp).toMatch(/with `after` set to `[^`]+` and `since` set to `next` again\./);

    const cli = formatChangedStories(data, ctx('copilot', 'cli'), {
      after: './src/Badge.stories.tsx',
    });
    expect(cli).toContain(
      `run \`npx storybook tools stories changed --since next --storyFiles '["<story file>"]'\` with them`
    );
  });

  it('lists only the story file a path spells, not another that ends the same way', () => {
    const data = changed([
      ...storiesOf('Button', 1, 2),
      ...storiesOf('Button', 2, 2).map((story) => ({
        ...story,
        storyId: `ui-${story.storyId}`,
        title: 'UI/Button',
        importPath: './packages/ui/src/Button.stories.tsx',
      })),
    ]);

    const exact = formatChangedStories(data, ctx(), {
      storyFiles: ['./packages/ui/src/Button.stories.tsx'],
    });
    expect(exact).toContain('The story IDs of 1 story file');
    expect(exact).toContain('- `ui-button--state-0`');
    expect(exact).not.toContain('- `button--state-0`');

    const ambiguous = formatChangedStories(data, ctx(), {
      storyFiles: ['/repo/packages/ui/src/Button.stories.tsx'],
    });
    expect(ambiguous).toContain(
      '`/repo/packages/ui/src/Button.stories.tsx` matches several changed story files: `./src/Button.stories.tsx`, `./packages/ui/src/Button.stories.tsx`. Pass the one you mean as `stories-changed` lists it.'
    );
    expect(ambiguous).not.toContain('--state-');
  });

  it('lists the story IDs of the chosen story files, nearest first', () => {
    const text = formatChangedStories(changed(wideChange(3, 40)), ctx('copilot'), {
      storyFiles: ['src/App.stories.tsx', '/repo/src/Badge.stories.tsx'],
    });

    expect(text).toContain('The story IDs of 2 story files, nearest to the changed files first:');
    expect(text.indexOf('Badge (`./src/Badge.stories.tsx`, distance 1, modified):')).toBeLessThan(
      text.indexOf('App (`./src/App.stories.tsx`, distance 5):')
    );
    expect(text).toContain('- `app--state-39`');
    expect(text).toContain('curating these story IDs');
  });

  it('stops the story IDs of the chosen story files where they no longer fit, and reaches the rest', () => {
    const data = changed(wideChange(3, 300));
    const storyFiles = ['./src/Badge.stories.tsx', './src/Panel2x0.stories.tsx'];
    const listedIn = (text: string) =>
      [...text.matchAll(/^- `([a-z0-9]+--state-\d+)`/gm)].map(([, storyId]) => storyId);
    const cursorIn = (text: string) => text.match(/`after` set to `([^`]+)`/)?.[1];

    let text = formatChangedStories(data, ctx('copilot'), { storyFiles });
    expect(text).toContain('- `badge--state-299`');
    expect(text).toMatch(
      /\d+ more stories of these story files are not listed\. To list them, call `stories-changed` again with the same `storyFiles`, and `after` set to `panel2x0--state-\d+`\./
    );
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);

    const listed = listedIn(text);
    for (let after = cursorIn(text); after !== undefined; after = cursorIn(text)) {
      text = formatChangedStories(data, ctx('copilot'), { storyFiles, after });
      expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
      listed.push(...listedIn(text));
      expect(listed.length).toBeLessThanOrEqual(600);
    }
    expect(new Set(listed).size).toBe(600);
  });

  it('keeps one story file with more stories than fit within the limit', () => {
    const data = changed(storiesOf('Table', 1, 2_000));

    const text = formatChangedStories(data, ctx('copilot'), {
      storyFiles: ['./src/Table.stories.tsx'],
    });
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
    expect(text.split('\n').length).toBeLessThanOrEqual(2_000);
    expect(text).toContain('- `table--state-0`');
    expect(text).toMatch(/\d+ more stories of these story files are not listed\./);

    // The first list is bound the same way: one story file whose IDs do not fit lists none.
    const first = formatChangedStories(data, ctx('copilot'));
    expect(first).toContain('- `./src/Table.stories.tsx`: Table (2000 stories)');
    expect(new TextEncoder().encode(first).length).toBeLessThanOrEqual(8_192);
  });

  it('names a story file or a story that is too long by itself, so the next call can pass it', () => {
    const long = 'x'.repeat(20_000);
    const data = changed([
      ...storiesOf('Badge', 1, 1),
      { ...storiesOf('Wide', 2, 1)[0], title: long, name: long },
      ...storiesOf('App', 3, 1),
    ]);

    const files = formatChangedStories(data, ctx('copilot'), { after: './src/Badge.stories.tsx' });
    expect(files).toContain(
      'The next story file, `./src/Wide.stories.tsx`, does not fit in what you can read whole. To list the story files after it, call `stories-changed` again with `after` set to `./src/Wide.stories.tsx`.'
    );
    expect(new TextEncoder().encode(files).length).toBeLessThanOrEqual(8_192);

    const stories = formatChangedStories(data, ctx('copilot'), {
      storyFiles: ['./src/Wide.stories.tsx'],
    });
    expect(stories).toContain(
      'The next story, `wide--state-0`, does not fit in what you can read whole. To list the stories after it, call `stories-changed` again with the same `storyFiles`, and `after` set to `wide--state-0`.'
    );
    expect(new TextEncoder().encode(stories).length).toBeLessThanOrEqual(8_192);
  });

  it('says so when `after` is not a story of the chosen story files', () => {
    expect(
      formatChangedStories(changed(wideChange(3, 4)), ctx(), {
        storyFiles: ['./src/Badge.stories.tsx'],
        after: 'app--state-0',
      })
    ).toContain(
      '`app--state-0` is not a story of these story files. With `storyFiles`, pass `after` as an earlier result of `stories-changed` gave it.'
    );
  });
});
