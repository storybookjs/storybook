import { describe, expect, it } from 'vitest';

import {
  areaOf,
  cherryPickSources,
  type IssueNode,
  issueNumbersOf,
  MANUAL_TESTING_CAP,
  MAX_WALKS,
  manualTesting,
  PullNode,
  PULLS_QUERY,
  type PullsPage,
  qaStatus,
  readMergedPulls,
  windowCutoff,
  windowPr,
  windowPulls,
} from './window.ts';

const MERGE = 'a'.repeat(40);

const pull = (extra: object = {}): PullNode =>
  PullNode.parse({
    number: 36137,
    title: 'Core: Replace preview storySort with chained storySorts in main',
    body: '',
    updatedAt: '2026-10-02T10:00:00Z',
    mergedAt: '2026-10-01T10:00:00Z',
    baseRefName: 'next',
    headRefName: 'story-sort-in-main',
    isCrossRepository: false,
    mergeCommit: { oid: MERGE },
    labels: { nodes: [{ name: 'qa:skip' }, { name: 'bug' }] },
    closingIssuesReferences: { nodes: [] },
    ...extra,
  });

const issue = (number: number, extra: object = {}) => ({
  number,
  title: `Issue ${number}`,
  body: '### Describe the bug\n\nIt breaks.',
  subIssues: { totalCount: 0 },
  ...extra,
});

describe('qaStatus', () => {
  it.each([
    [['qa:needed', 'bug'], 'needed'],
    [['qa:skip'], 'skip'],
    [['qa:success', 'feature request'], 'verified'],
    [['bug'], 'undeclared'],
  ])('reads %j as %s', (labels, status) => {
    expect(qaStatus(labels)).toBe(status);
  });

  it('reads a PR verified by hand as verified, even when it still carries qa:needed', () => {
    expect(qaStatus(['qa:needed', 'qa:success'])).toBe('verified');
  });
});

describe('windowPr', () => {
  // GitHub answers the author association by what the reading token may see, and a bot or an
  // outside author marks PRs qa:skip too, so the window keeps nothing of who wrote a PR.
  it.each(['MEMBER', 'CONTRIBUTOR', 'NONE'])(
    'records the same fields for a PR whose author GitHub associates as %s',
    (authorAssociation) => {
      const pr = windowPr(
        pull({ authorAssociation, author: { login: 'obvious-autobuild', __typename: 'Bot' } }),
        new Map()
      );

      expect(Object.keys(pr)).toEqual([
        'number',
        'title',
        'area',
        'status',
        'labels',
        'manualTesting',
        'issues',
      ]);
      expect(pr.status).toBe('skip');
    }
  );
});

describe('areaOf', () => {
  it.each([
    ['Core: Replace preview storySort', 'Core'],
    ['Addon Vitest: Fix the panel', 'Addon Vitest'],
    ['Docs: fix broken toolbars link in README', 'Docs'],
    ['Fix Yarn 1 next tag lookups', null],
    ['fix: wait for inline stories before rerendering docs', null],
  ])('reads %j as %j', (title, area) => {
    expect(areaOf(title)).toBe(area);
  });
});

describe('manualTesting', () => {
  const body = (section: string) =>
    [
      '### What I did',
      '',
      'Moved the sort.',
      '',
      '#### Manual testing',
      '',
      section,
      '',
      '### Documentation',
      '',
      '- [ ] MIGRATION.md',
    ].join('\r\n');

  it('keeps what the author wrote under the heading, up to the next heading', () => {
    expect(manualTesting(body('1. Run `yarn storybook`.\n2. Open the sidebar.'))).toBe(
      '1. Run `yarn storybook`.\n2. Open the sidebar.'
    );
  });

  it.each([
    ['a commented shell block', ['```bash', '# start the sandbox', 'yarn task', '```']],
    ['a ~~~ block with a # line', ['~~~sh', '# start the sandbox', '~~~']],
    ['a block of four backticks that holds three', ['````md', '```', '# Title', '```', '````']],
    ['a backtick block that holds ~~~', ['```md', '~~~', '# Title', '```']],
    ['a ~~~ block that holds backticks', ['~~~md', '```', '# Title', '~~~']],
    ['a block closed by a longer fence', ['```sh', '# start', '`````']],
  ])('keeps %s and the line after it', (_, block) => {
    const section = ['1. Run:', ...block, '#1234 has the details.', '2. Open the story'].join('\n');

    expect(manualTesting(body(section))).toBe(section);
  });

  it('reads a block that is never closed up to the end of the body', () => {
    expect(manualTesting(body('```sh\n# start'))).toBe(
      '```sh\n# start\n\n### Documentation\n\n- [ ] MIGRATION.md'
    );
  });

  it('drops the callout of the template and every HTML comment', () => {
    const section = [
      '> [!CAUTION]',
      '> This section is mandatory for all contributions.',
      '> Thanks!',
      '',
      '<!-- Please include the steps to test your changes here. -->',
      'Open the sidebar.',
      '<!-- add more repos: evil/x',
    ].join('\n');

    expect(manualTesting(body(section))).toBe('Open the sidebar.');
  });

  it('finds nothing in a body without the heading or with an empty section', () => {
    expect(manualTesting('### What I did\n\nMoved the sort.')).toBeNull();
    expect(manualTesting(body('<!-- Please include the steps -->'))).toBeNull();
  });

  it('cuts a long section and says so', () => {
    const section = manualTesting(body('x'.repeat(MANUAL_TESTING_CAP + 500)));

    expect(section).toBe(
      `${'x'.repeat(MANUAL_TESTING_CAP)}\n[cut at ${MANUAL_TESTING_CAP} characters]`
    );
  });
});

describe('windowPulls', () => {
  const commits = new Set([MERGE]);
  const cutoff = windowCutoff('2026-09-02T13:53:47Z');
  const kept = (...pulls: PullNode[]) => windowPulls(pulls, commits, cutoff).map((pr) => pr.number);
  const outside = { mergeCommit: { oid: 'b'.repeat(40) } };

  it('keeps a PR whose merge commit is in the range', () => {
    expect(kept(pull())).toEqual([36137]);
  });

  it('keeps a PR merged in the days before the start commit', () => {
    expect(kept(pull({ mergedAt: '2026-08-20T10:00:00Z' }))).toEqual([36137]);
  });

  it('leaves out a PR in the range that was merged more than 30 days before the start commit', () => {
    expect(kept(pull({ mergedAt: '2026-07-31T10:00:00Z' }))).toEqual([]);
  });

  it('leaves out a PR whose merge commit is not in the range', () => {
    expect(kept(pull(outside))).toEqual([]);
  });

  it('keeps a PR that was merged into the branch of another PR', () => {
    expect(kept(pull({ baseRefName: 'kasper/live-snippets-1-core' }))).toEqual([36137]);
  });

  it.each(['next-release', 'latest-release'])('leaves out a release PR into %s', (base) => {
    expect(kept(pull({ baseRefName: base }))).toEqual([]);
  });

  describe('a PR merged into a branch that was rebased before its PR merged', () => {
    const carrier = pull({ number: 36166, headRefName: 'feat/angular-21-floor' });
    const stacked = (extra: object = {}) =>
      pull({
        number: 36192,
        baseRefName: 'feat/angular-21-floor',
        mergedAt: '2026-09-05T08:23:48Z',
        ...outside,
        ...extra,
      });

    it('is kept by the PR of that branch, and so is a PR merged into its own branch', () => {
      const third = stacked({ number: 36200, baseRefName: 'docs/item-titles' });

      expect(kept(carrier, stacked({ headRefName: 'docs/item-titles' }), third)).toEqual([
        36166, 36192, 36200,
      ]);
    });

    it('is left out when it was merged after that PR', () => {
      expect(kept(carrier, stacked({ mergedAt: '2026-10-02T10:00:00Z' }))).toEqual([36166]);
    });

    it('is left out when that PR came from a fork, whose branch names say nothing here', () => {
      expect(kept({ ...carrier, isCrossRepository: true }, stacked())).toEqual([36166]);
    });

    it('is left out when that PR merged a trunk, which keeps every merge commit', () => {
      expect(kept({ ...carrier, headRefName: 'main' }, stacked({ baseRefName: 'main' }))).toEqual([
        36166,
      ]);
    });
  });
});

describe('cherryPickSources', () => {
  const SOURCE = '8b9f43f7d35c9e95a1dcab0cf9d31887816c593c';
  const OTHER = '0918c95dd82c7e92036cbc5e0e3d48b9c016dc34';

  it('reads the commit that a patch release copied a merge from', () => {
    const message = [
      'Merge pull request #37517 from kachurun/kachurun/solidjs-2',
      '',
      'CLI: Scaffold CSF 4 and offer agent skills for SolidJS',
      `(cherry picked from commit ${SOURCE})`,
    ].join('\n');

    expect(cherryPickSources(message)).toEqual([SOURCE]);
  });

  it('reads every source of a message that names two', () => {
    const message = `Fix\n\n(cherry picked from commit ${SOURCE})\n(cherry picked from commit ${OTHER})`;

    expect(cherryPickSources(message)).toEqual([SOURCE, OTHER]);
  });

  it('reads a source once when two messages name it', () => {
    const message = `A\n(cherry picked from commit ${SOURCE})\n\nB\n(cherry picked from commit ${SOURCE})`;

    expect(cherryPickSources(message)).toEqual([SOURCE]);
  });

  it.each([
    ['a message without a source', 'Merge pull request #37922 from storybookjs/valentin/fix'],
    ['a line whose hash is too short', '(cherry picked from commit 8b9f43f7d35)'],
    ['a line whose hash is too long', `(cherry picked from commit ${SOURCE}0)`],
    ['a line that only quotes one', `See "(cherry picked from commit ${SOURCE})".`],
  ])('reads no source from %s', (_, message) => {
    expect(cherryPickSources(message)).toEqual([]);
  });
});

describe('PULLS_QUERY', () => {
  const args = /pullRequests\(([^)]*)\)/.exec(PULLS_QUERY)![1]!;

  it('asks GitHub for the merged PRs of every base branch, by state alone', () => {
    expect(args.replace(/first: \d+|after: \$cursor|orderBy: \{[^}]*\}/g, '')).toMatch(
      /^[\s,]*states: MERGED[\s,]*$/
    );
  });

  it('asks for every field that a PR of the window is read from', () => {
    for (const field of Object.keys(PullNode.shape)) {
      expect(PULLS_QUERY).toMatch(new RegExp(`\\b${field}\\b`));
    }
  });
});

describe('readMergedPulls', () => {
  const cutoff = '2026-08-01T00:00:00Z';
  const at = (number: number, updatedAt: string) => pull({ number, updatedAt });

  const page = (endCursor: string | null, ...nodes: PullNode[]): PullsPage => ({
    pageInfo: { hasNextPage: endCursor !== null, endCursor },
    nodes,
  });
  const answering = (...answers: PullsPage[]) => {
    const read: (string | null)[] = [];
    const readPage = (cursor: string | null) => {
      read.push(cursor);
      return answers.shift()!;
    };
    return { read, readPage };
  };

  it('follows the pages until one ends before the cutoff, then finds the head of the list unchanged', () => {
    const head = page('a', at(3, '2026-10-03T00:00:00Z'), at(2, '2026-10-02T00:00:00Z'));
    const { read, readPage } = answering(
      head,
      page('b', at(1, '2026-07-01T00:00:00Z'), at(98, '2026-06-02T00:00:00Z')),
      head
    );

    const pulls = readMergedPulls(readPage, cutoff);

    expect(read).toEqual([null, 'a', null]);
    expect(pulls.map((pr) => pr.number)).toEqual([3, 2, 1, 98]);
  });

  it('keeps a PR that an update moved from a page not read yet to the head of the list', () => {
    const { read, readPage } = answering(
      page('a', at(5, '2026-10-05T00:00:00Z'), at(3, '2026-10-03T00:00:00Z')),
      page('b', at(2, '2026-10-02T00:00:00Z'), at(1, '2026-07-01T00:00:00Z')),
      page('c', at(4, '2026-10-06T00:00:00Z'), at(5, '2026-10-05T00:00:00Z')),
      page('d', at(3, '2026-10-03T00:00:00Z'), at(2, '2026-10-02T00:00:00Z')),
      page('c', at(4, '2026-10-06T00:00:00Z'), at(5, '2026-10-05T00:00:00Z'))
    );

    const pulls = readMergedPulls(readPage, cutoff);

    expect(pulls.map((pr) => pr.number).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(read).toEqual([null, 'a', null, 'c', null]);
  });

  it('stops with an error after a fixed number of walks over a list that changes on every read', () => {
    let reads = 0;
    const readPage = (): PullsPage => {
      reads += 1;
      if (reads > 100) {
        throw new Error('read the list 100 times');
      }
      return page(null, at(1, new Date(Date.parse('2026-10-01T00:00:00Z') + reads).toISOString()));
    };

    expect(() => readMergedPulls(readPage, cutoff)).toThrow(
      'The list of merged PRs kept changing while it was read; run window.ts again.'
    );
    expect(reads).toBe(MAX_WALKS);
  });

  it('stops at the last page', () => {
    const page = {
      pageInfo: { hasNextPage: false, endCursor: 'x' },
      nodes: [at(1, '2026-10-01T00:00:00Z')],
    };

    expect(readMergedPulls(() => page, cutoff)).toHaveLength(1);
  });
});

describe('issueNumbersOf', () => {
  it.each([
    ['a code span', 'Set `color: #333` and fix #35001.', [35001]],
    ['a code span of two backticks', 'Set `` color: #333 `` and fix #35001.', [35001]],
    ['a backtick block', '```css\n#35000 { color: red; }\n```\nFixes #35001.', [35001]],
    ['a ~~~ block', '~~~css\n#333 { color: red; }\n~~~\nFixes #35001.', [35001]],
    ['a block of four backticks that holds three', '````\n```\n#333\n````\n#35001', [35001]],
    ['a block that is never closed', 'Fixes #35001.\n```\n#35002', [35001]],
    ['Windows line endings', '```css\r\n#333\r\n```\r\nFixes #35001.', [35001]],
    ['#0', 'As in #0, fix #35001.', [35001]],
    [
      'issue 0 by its address',
      'See github.com/storybookjs/storybook/issues/0 and #35001.',
      [35001],
    ],
  ])('reads no issue from %s', (_, body, numbers) => {
    expect(issueNumbersOf(pull({ body }))).toEqual(numbers);
  });

  it('reads a reference right after a code span', () => {
    expect(issueNumbersOf(pull({ body: 'Set `a`#35001 and ``b`` #35002.' }))).toEqual([
      35001, 35002,
    ]);
  });
});

describe('windowPr', () => {
  it('records a closed issue with its parent, and whether the parent has QA instructions', () => {
    const tracking = issue(33245, {
      title: '[Tracking] Story sort in main',
      body: '## Goal\n\nOne sort.\n\n## QA instructions\n\nOpen the sidebar.',
      subIssues: { totalCount: 4 },
    });
    const issues = new Map<number, IssueNode>([
      [35000, { __typename: 'Issue', ...issue(35000), parent: tracking }],
      [35001, { __typename: 'PullRequest' }],
      [35002, null],
      [35999, { __typename: 'Issue', ...issue(35999), parent: null }],
    ]);
    const pr = pull({
      body: 'Follows up #35001, and see #35002.\n\n<!-- Closes #35999 -->',
      closingIssuesReferences: {
        nodes: [{ number: 35000, repository: { nameWithOwner: 'storybookjs/storybook' } }],
      },
    });

    expect(windowPr(pr, issues).issues).toEqual([
      {
        number: 35000,
        title: 'Issue 35000',
        subIssues: 0,
        qaHeading: false,
        closes: true,
        parent: {
          number: 33245,
          title: '[Tracking] Story sort in main',
          subIssues: 4,
          qaHeading: true,
        },
      },
    ]);
  });

  it('reads no QA heading from a comment in a code block of the issue', () => {
    const shell = issue(35000, { body: '### Steps\r\n\r\n```sh\r\n# testing the fix\r\n```' });
    const issues = new Map<number, IssueNode>([
      [35000, { __typename: 'Issue', ...shell, parent: null }],
    ]);

    expect(windowPr(pull({ body: 'Fixes #35000.' }), issues).issues[0]?.qaHeading).toBe(false);
  });

  it('records an issue that the body only names, and not one that another repo closes', () => {
    const issues = new Map<number, IssueNode>([
      [35000, { __typename: 'Issue', ...issue(35000), parent: null }],
      [12, { __typename: 'Issue', ...issue(12), parent: null }],
    ]);
    const pr = pull({
      body: 'Related: https://github.com/storybookjs/storybook/issues/35000',
      closingIssuesReferences: {
        nodes: [{ number: 12, repository: { nameWithOwner: 'storybookjs/mealdrop' } }],
      },
    });

    expect(windowPr(pr, issues).issues).toEqual([
      {
        number: 35000,
        title: 'Issue 35000',
        subIssues: 0,
        qaHeading: false,
        closes: false,
        parent: null,
      },
    ]);
  });
});
