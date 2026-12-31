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
    expect(text).toContain(
      'Distance 3, 2 files sit between the story file and a changed file (60 story files, 60 stories): story files not listed, the list is too long for you to read whole.'
    );
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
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

  it('names the chosen story files that do not fit, and still lists the nearest', () => {
    const text = formatChangedStories(changed(wideChange(3, 300)), ctx('copilot'), {
      storyFiles: ['./src/Badge.stories.tsx', './src/Panel2x0.stories.tsx'],
    });

    expect(text).toContain('- `badge--state-299`');
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(8_192);
    expect(text).not.toContain('panel2x0--state-');
    expect(text).toContain(
      'Not listed, because the result would be too long for you to read whole: `./src/Panel2x0.stories.tsx`. Ask for them in another call.'
    );
  });
});
