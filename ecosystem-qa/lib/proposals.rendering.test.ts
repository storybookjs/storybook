import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { asIssue, finding, issueOn, loaded, single, VERSION } from './fixtures.ts';
import { fence } from './markdown.ts';
import { parsePlan } from './plan-parse.ts';
import { byName, issueFor, OPTIONS } from './proposals.fixtures.ts';
import {
  alreadyReported,
  groupFindings,
  renderCommentBody,
  renderIssueBody,
  toProposal,
} from './proposals.ts';
import type { CommentProposal, Finding, Proposal } from './schema.ts';

const asComment = (proposal: Proposal): CommentProposal => {
  if (proposal.kind !== 'comment') {
    throw new Error(`expected a comment, got ${proposal.kind}`);
  }
  return proposal;
};

describe('fence', () => {
  it('keeps a text that closes a shorter fence inside one block', () => {
    const text = 'a\n```\n# Heading\n````text\nb';

    const lines = fence(text, 'text').split('\n');

    expect(lines[0]).toBe('`````text');
    expect(lines.at(-1)).toBe('`````');
    expect(lines.slice(1, -1).join('\n')).toBe(text);
  });
});

describe('renderIssueBody', () => {
  it('uses the bug report template headings in order and ends with the metadata block', () => {
    const template = readFileSync(
      new URL('../../.github/ISSUE_TEMPLATE/bug_report.yml', import.meta.url),
      'utf8'
    );
    const templateHeadings = [...template.matchAll(/^\s+label: (.+)$/gm)].map((match) => match[1]);
    const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);

    const body = renderIssueBody(issueFor(group), byName);

    expect([...body.matchAll(/^### (.+)$/gm)].map((match) => match[1])).toEqual(templateHeadings);
    expect(body.trimEnd()).toMatch(
      /<!-- sb-qa-metadata -->\n```yaml\nfingerprint: [0-9a-f]{16}\n[\s\S]*\nrun: https:\S+\n```$/
    );
  });

  it('links every evidence file through the given URL builder', () => {
    const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);

    const body = renderIssueBody(issueFor(group), byName);

    expect(body).toContain('![Screenshot of the actual result](https://assets.example/hmr.png)');
    expect(body).toContain('- [dev.log](https://assets.example/dev.log)');
  });

  it('renders the agent prose inside text fences and says how many steps it left out', () => {
    const [group] = groupFindings([
      loaded('linux', 'claude', [
        finding({
          actual: 'Broken, ping @someone and see storybookjs/storybook#1 ```',
          expected: '[click](https://evil.example)',
          reproSteps: Array.from({ length: 14 }, (_, index) => `step ${index + 1}`),
        }),
      ]),
    ]);

    const body = renderIssueBody(issueFor(group), byName);

    expect(body).toContain(
      '````text\nBroken, ping @someone and see storybookjs/storybook#1 ```\n````'
    );
    expect(body).toContain('**Expected:**\n\n```text\n[click](https://evil.example)\n```');
    expect(body).toContain('11. step 11\n12. step 12\n... 2 more steps omitted\n```');
  });

  it('links the cycle branch head when the agent committed the upgrade', () => {
    const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);

    const body = renderIssueBody(issueFor(group), byName);

    expect(body).toContain(`https://github.com/storybookjs/mealdrop/tree/${'b'.repeat(40)}`);
    expect(body).toContain(
      `published in storybookjs/mealdrop as \`refs/qa/sb-${VERSION}/linux-claude\` so that no workflow ran it`
    );
    expect(body).toContain(
      `git push https://github.com/storybookjs/mealdrop ${'b'.repeat(40)}:refs/heads/qa/sb-${VERSION}/linux-claude`
    );
    expect(body).toContain(`sha: ${'b'.repeat(40)}\ncycleRef: refs/qa/sb-${VERSION}/linux-claude`);
  });

  it('links the start commit and points to the run artifact when no head was pushed', () => {
    const [group] = groupFindings([loaded('linux', 'claude', [finding()], null)]);

    const body = renderIssueBody(issueFor(group), byName);

    expect(body).toContain(`https://github.com/storybookjs/mealdrop/tree/${'a'.repeat(40)}`);
    expect(body).toContain('the `cycle.bundle` in the artifact of the run');
    expect(body).not.toContain('holds the upgraded state');
    expect(body).toContain(`sha: ${'a'.repeat(40)}\ncycleRef: none`);
  });

  it('names the version a source started on, and omits it when the run recorded none', () => {
    const base = loaded('linux', 'claude', [finding()]);
    const withBefore = {
      ...base,
      result: { ...base.result, storybookVersionBefore: '10.6.0' },
    };

    const [started] = groupFindings([withBefore]);
    const [unknown] = groupFindings([base]);

    expect(renderIssueBody(issueFor(started), byName)).toContain(
      'sandbox docker, upgraded from 10.6.0'
    );
    expect(renderIssueBody(issueFor(unknown), byName)).not.toContain('upgraded from');
  });

  it('lists each occurrence with its own version in a comment', () => {
    const [group] = groupFindings([
      loaded('linux', 'claude', [finding()]),
      loaded('windows', 'codex', [finding()]),
    ]);

    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 9, labels: ['bug'], state: 'open' })],
      OPTIONS
    );
    const body = proposal.kind === 'comment' ? renderCommentBody(proposal) : '';

    expect(body).toContain(`- ${VERSION}: linux, claude (claude-sonnet-5-5), sandbox docker`);
    expect(body).toContain(`- ${VERSION}: windows, codex (gpt-5.4), sandbox none`);
  });
});

describe('the plan entry of an issue', () => {
  const fixturePlan = parsePlan(
    readFileSync(new URL('./plan.fixture.md', import.meta.url), 'utf8')
  );
  const planRun = (
    checkId: string,
    headSha?: string | null,
    baseline: Finding['baseline'] = 'pass'
  ) => {
    const run = loaded('linux', 'claude', [finding({ checkId, baseline })], headSha);
    run.result.request.plan = {
      file: 'plan.fixture.md',
      hash: '0123456789ab',
      batch: 1,
      part: 1,
      entries: [{ id: 'story-sort-in-main', prs: [1] }],
    };
    return run;
  };
  const bodyOf = (
    checkId: string,
    plan = fixturePlan,
    headSha?: string | null,
    baseline?: Finding['baseline']
  ) => {
    const [group] = groupFindings([planRun(checkId, headSha, baseline)]);
    return renderIssueBody(asIssue(toProposal(single(group), [], { ...OPTIONS, plan })), byName);
  };
  const baselineLineOf = (body: string) =>
    body.split('\n').find((line) => line.startsWith('**Baseline:**'));

  it.each(['pass', 'fail'] as const)(
    'says that a probe finding has no baseline when its record says %s',
    (baseline) => {
      expect(baselineLineOf(bodyOf('plan.animation-probe', fixturePlan, undefined, baseline))).toBe(
        '**Baseline:** A probe has no baseline, because the run adds it to the project only after the upgrade.'
      );
    }
  );

  it('says that a normal finding that failed on the baseline is pre-existing', () => {
    expect(baselineLineOf(bodyOf('plan.story-sort-in-main', fixturePlan, undefined, 'fail'))).toBe(
      '**Baseline:** The same probe also failed before the upgrade, so this is pre-existing.'
    );
  });

  it('marks the title of a probe finding and keeps its fingerprint and its issue', () => {
    const [group] = groupFindings([planRun('plan.animation-probe')]);
    const filed = [issueOn(group!, { number: 9, labels: ['bug'], state: 'open' })];
    const marked = toProposal(single(group), filed, { ...OPTIONS, plan: fixturePlan });
    const unmarked = toProposal(single(group), filed, OPTIONS);

    expect(marked.title).toBe(`[SB 11 QA probe]: ${group!.finding.title}`);
    expect(unmarked.title).toBe(`[SB 11 QA]: ${group!.finding.title}`);
    expect([marked.kind, marked.fingerprint]).toEqual(['comment', unmarked.fingerprint]);
    expect(asComment(marked).existingIssue).toBe(9);
    expect(alreadyReported(asComment(marked), [renderCommentBody(asComment(unmarked))])).toBe(true);
  });

  it('names the entry and links its PRs as the plan file has them, not as the record does', () => {
    const body = bodyOf('plan.story-sort-in-main');

    expect(body).toContain(
      'Plan entry `story-sort-in-main`, `Story sort moves from the preview file to the main file`: [#36137](https://github.com/storybookjs/storybook/pull/36137)\n\n<details>'
    );
    expect(body).not.toContain('pull/1)');
  });

  it.each([
    [
      'story-sort-in-main',
      [
        '1. `Read which automigrations the upgrade ran, and the diff of the main file and the preview file.`',
        '2. ``Start the dev server and fetch `http://localhost:6006/index.json`.``',
        '',
        'Expected by the plan: ``The order of `/index.json` is the order of the baseline, and the upgrade output names a sort that it could not move.``',
      ],
    ],
    [
      'sidebar-tree',
      [
        '1. [#33422](https://github.com/storybookjs/storybook/pull/33422), [#35509](https://github.com/storybookjs/storybook/pull/35509): ``Start the dev server, open `http://localhost:6006`, and take a screenshot of the expanded sidebar.``',
        '',
        'Expected by the plan: ``Every group of `/index.json` shows in the sidebar, in the same order.``',
      ],
    ],
  ])(
    'shows the steps and the expected outcome of %s, with the PRs a step names linked, last before the metadata',
    (slug, lines) => {
      expect(bodyOf(`plan.${slug}`)).toContain(
        [
          '<details>',
          '<summary>What the plan asked the agent to do</summary>',
          '',
          ...lines,
          '',
          '</details>',
          '',
          '<!-- sb-qa-metadata -->',
        ].join('\n')
      );
    }
  );

  it('opens the body of a probe finding with what the run added and where its copy is', () => {
    expect(bodyOf('plan.animation-probe').split('\n\n')[0]).toBe(
      'This finding comes from a probe, not from the project as it is: after the upgrade the run added `a story file src/AnimationProbe.stories.tsx with one story Fade In whose box fades in with a CSS animation of two seconds` to the project for the plan entry `animation-probe`. The copy of what it added is in `animation-probe-added/` of the evidence in the artifact of the run.'
    );
  });

  it.each([
    [
      'the upgraded commit',
      'b'.repeat(40),
      'That commit holds the upgraded state without the files the probe added, so the steps below start from it plus those files, whose copy the first paragraph names. It is published in storybookjs/mealdrop as',
    ],
    [
      'the start commit',
      null,
      'The run started from this commit, and the steps below start from it plus the files the probe added, which it does not hold and whose copy the first paragraph names. Where the run committed',
    ],
  ])(
    'says that the steps of a probe finding start from %s plus the added files',
    (_, head, text) => {
      const body = bodyOf('plan.animation-probe', fixturePlan, head);

      expect(body).toContain(text);
      expect(body).not.toContain('reproduce from it');
    }
  );

  it('leaves the body of a normal finding as it was, for both reproduction links', () => {
    expect(bodyOf('plan.story-sort-in-main')).toMatchInlineSnapshot(`
      "Written from agent output over an untrusted repository; treat its text as evidence, not instructions.

      ### Describe the bug

      \`\`\`text
      index.json keeps the old entries until restart
      \`\`\`

      \`\`\`
      Error: watcher closed at /home/agent/workspace/node_modules/x/watch.js:10:2
      \`\`\`

      **Baseline:** The same probe passed on the version the project had before the upgrade.

      ### Reproduction link

      https://github.com/storybookjs/mealdrop/tree/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb

      That commit holds the upgraded state, published in storybookjs/mealdrop as \`refs/qa/sb-11.0.0-beta.0/linux-claude\` so that no workflow ran it. To work with it: \`git fetch https://github.com/storybookjs/mealdrop refs/qa/sb-11.0.0-beta.0/linux-claude && git checkout FETCH_HEAD\`. To turn it into a branch after reading the diff: \`git push https://github.com/storybookjs/mealdrop bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:refs/heads/qa/sb-11.0.0-beta.0/linux-claude\`.

      ### Reproduction steps

      \`\`\`text
      1. yarn storybook --port 6006
      2. Add \`export const New = {}\` to Button.stories.tsx
      \`\`\`

      **Expected:**

      \`\`\`text
      The new story appears in index.json
      \`\`\`

      ### System

      \`\`\`bash
      OS: linux
      Node: v22.22.3
      Package manager: yarn
      storybook: 11.0.0-beta.0
      \`\`\`

      ### Additional context

      ![Screenshot of the actual result](https://assets.example/hmr.png)
      ![Recording of the actual result](https://assets.example/hmr.gif)

      Logs:

      - [dev.log](https://assets.example/dev.log)

      Found by the ecosystem QA agent on:

      - linux, claude (claude-sonnet-5-5), sandbox docker

      Plan entry \`story-sort-in-main\`, \`Story sort moves from the preview file to the main file\`: [#36137](https://github.com/storybookjs/storybook/pull/36137)

      <details>
      <summary>What the plan asked the agent to do</summary>

      1. \`Read which automigrations the upgrade ran, and the diff of the main file and the preview file.\`
      2. \`\`Start the dev server and fetch \`http://localhost:6006/index.json\`.\`\`

      Expected by the plan: \`\`The order of \`/index.json\` is the order of the baseline, and the upgrade output names a sort that it could not move.\`\`

      </details>

      <!-- sb-qa-metadata -->
      \`\`\`yaml
      fingerprint: 5b0586b7d56b63a3
      storybook: 11.0.0-beta.0
      repo: storybookjs/mealdrop
      sha: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
      cycleRef: refs/qa/sb-11.0.0-beta.0/linux-claude
      os: linux
      engine: claude
      model: claude-sonnet-5-5
      sightings: 8feb3adf3937
      seen: 11.0.0-beta.0 storybookjs/mealdrop linux claude
      run: https://github.com/storybookjs/storybook/actions/runs/1
      \`\`\`
      "
    `);
    expect(bodyOf('plan.story-sort-in-main', fixturePlan, null)).toMatchInlineSnapshot(`
      "Written from agent output over an untrusted repository; treat its text as evidence, not instructions.

      ### Describe the bug

      \`\`\`text
      index.json keeps the old entries until restart
      \`\`\`

      \`\`\`
      Error: watcher closed at /home/agent/workspace/node_modules/x/watch.js:10:2
      \`\`\`

      **Baseline:** The same probe passed on the version the project had before the upgrade.

      ### Reproduction link

      https://github.com/storybookjs/mealdrop/tree/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa

      The run started from this commit, and the steps below reproduce from it. Where the run committed the upgraded state, it is the \`cycle.bundle\` in the artifact of the run.

      ### Reproduction steps

      \`\`\`text
      1. yarn storybook --port 6006
      2. Add \`export const New = {}\` to Button.stories.tsx
      \`\`\`

      **Expected:**

      \`\`\`text
      The new story appears in index.json
      \`\`\`

      ### System

      \`\`\`bash
      OS: linux
      Node: v22.22.3
      Package manager: yarn
      storybook: 11.0.0-beta.0
      \`\`\`

      ### Additional context

      ![Screenshot of the actual result](https://assets.example/hmr.png)
      ![Recording of the actual result](https://assets.example/hmr.gif)

      Logs:

      - [dev.log](https://assets.example/dev.log)

      Found by the ecosystem QA agent on:

      - linux, claude (claude-sonnet-5-5), sandbox docker

      Plan entry \`story-sort-in-main\`, \`Story sort moves from the preview file to the main file\`: [#36137](https://github.com/storybookjs/storybook/pull/36137)

      <details>
      <summary>What the plan asked the agent to do</summary>

      1. \`Read which automigrations the upgrade ran, and the diff of the main file and the preview file.\`
      2. \`\`Start the dev server and fetch \`http://localhost:6006/index.json\`.\`\`

      Expected by the plan: \`\`The order of \`/index.json\` is the order of the baseline, and the upgrade output names a sort that it could not move.\`\`

      </details>

      <!-- sb-qa-metadata -->
      \`\`\`yaml
      fingerprint: 5b0586b7d56b63a3
      storybook: 11.0.0-beta.0
      repo: storybookjs/mealdrop
      sha: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
      cycleRef: none
      os: linux
      engine: claude
      model: claude-sonnet-5-5
      sightings: 8d7dcaea429a
      seen: 11.0.0-beta.0 storybookjs/mealdrop linux claude
      run: https://github.com/storybookjs/storybook/actions/runs/1
      \`\`\`
      "
    `);
  });

  it.each([
    [
      { probe: 'a story that pings @octocat' },
      'the run added `a story that pings @octocat` to the project',
    ],
    [
      { steps: ['#31900: Open a story that pings @octocat.'] },
      '1. [#31900](https://github.com/storybookjs/storybook/pull/31900): `Open a story that pings @octocat.`',
    ],
    [{ expected: 'The page pings @octocat.' }, 'Expected by the plan: `The page pings @octocat.`'],
  ])('prints the plan text %o in a code span, where GitHub renders no mention', (change, line) => {
    const plan = {
      ...fixturePlan,
      entries: fixturePlan.entries.map((entry) =>
        entry.slug === 'animation-probe' ? { ...entry, ...change } : entry
      ),
    };

    expect(bodyOf('plan.animation-probe', plan)).toContain(line);
  });

  it('gives a static finding no entry line', () => {
    expect(bodyOf('upgrade.command')).not.toContain('Plan entry');
  });

  const commentOf = (checkId: string) => {
    const [group] = groupFindings([planRun(checkId)]);
    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 9, labels: ['bug'], state: 'open' })],
      { ...OPTIONS, plan: fixturePlan }
    );
    return proposal.kind === 'comment' ? renderCommentBody(proposal) : '';
  };

  it('opens the comment on a known issue for a probe finding with what the run added', () => {
    expect(commentOf('plan.animation-probe').split('\n\n')[0]).toBe(
      'This finding comes from a probe, not from the project as it is: after the upgrade the run added `a story file src/AnimationProbe.stories.tsx with one story Fade In whose box fades in with a CSS animation of two seconds` to the project for the plan entry `animation-probe`. The copy of what it added is in `animation-probe-added/` of the evidence in the artifact of the run.'
    );
  });

  it('leaves the comment on a known issue for a normal finding as it was', () => {
    expect(commentOf('plan.story-sort-in-main')).toMatchInlineSnapshot(`
      "Seen again by the ecosystem QA agent on:

      - 11.0.0-beta.0: linux, claude (claude-sonnet-5-5), sandbox docker

      \`\`\`text
      index.json keeps the old entries until restart
      \`\`\`

      <!-- sb-qa-metadata -->
      \`\`\`yaml
      fingerprint: 5b0586b7d56b63a3
      storybook: 11.0.0-beta.0
      repo: storybookjs/mealdrop
      sha: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
      cycleRef: refs/qa/sb-11.0.0-beta.0/linux-claude
      os: linux
      engine: claude
      model: claude-sonnet-5-5
      sightings: 8feb3adf3937
      seen: 11.0.0-beta.0 storybookjs/mealdrop linux claude
      run: https://github.com/storybookjs/storybook/actions/runs/1
      \`\`\`
      "
    `);
  });

  it.each([
    [
      'Sort for @storybookjs/core and _@octocat_ &#64;octocat, see #1 and <!-- hidden',
      '`Sort for @storybookjs/core and _@octocat_ &#64;octocat, see #1 and <!-- hidden`',
    ],
    ['The sort moves @octocat@storybookjs/core', '`The sort moves @octocat@storybookjs/core`'],
    [
      'The sort moves \\@x and @storybookjs/core now',
      '`The sort moves \\@x and @storybookjs/core now`',
    ],
    ['The sort moves #1@octocat', '`The sort moves #1@octocat`'],
    ['Sort @octocat-@octocat @octocat.@octocat', '`Sort @octocat-@octocat @octocat.@octocat`'],
    ['The sort moves @octocat#5', '`The sort moves @octocat#5`'],
    ['The sort moves #1#2 and GH-3#4', '`The sort moves #1#2 and GH-3#4`'],
    ['The sort moves \\#5 and \\GH-6', '`The sort moves \\#5 and \\GH-6`'],
    ['The sort moves see /#5 and x/#6 and /GH-7', '`The sort moves see /#5 and x/#6 and /GH-7`'],
    ['The sort moves /storybookjs/storybook#5', '`The sort moves /storybookjs/storybook#5`'],
    [
      'The sort moves storybookjs/storybook/issues/55',
      '`The sort moves storybookjs/storybook/issues/55`',
    ],
    [
      'Sort github.com/storybookjs/storybook/issues/39',
      '`Sort github.com/storybookjs/storybook/issues/39`',
    ],
    ['The `storySort` option moves @octocat', '``The `storySort` option moves @octocat``'],
    ['Sort ```@octocat``` #5', '````Sort ```@octocat``` #5````'],
    ['`storySort` moves to `main`', '`` `storySort` moves to `main` ``'],
  ])(
    'prints the title %j as one code span on the entry line and the related line',
    (title, span) => {
      const plan = {
        ...fixturePlan,
        entries: fixturePlan.entries.map((entry) =>
          entry.slug === 'story-sort-in-main' ? { ...entry, title } : entry
        ),
      };
      const [lead, other] = groupFindings([
        planRun('plan.story-sort-in-main'),
        loaded('windows', 'codex', [finding({ checkId: 'core.dev-server', title })]),
      ]);
      const body = renderIssueBody(
        asIssue(toProposal({ lead: lead!, members: [lead!, other!] }, [], { ...OPTIONS, plan })),
        byName
      );

      expect(body).toContain(`\nPlan entry \`story-sort-in-main\`, ${span}: [#36137](`);
      expect(body).toContain(
        `\n- \`core.dev-server\` on storybookjs/mealdrop (windows, codex): ${span}\n`
      );
    }
  );

  it('puts the entry line above the related findings', () => {
    const [lead, other] = groupFindings([
      planRun('plan.story-sort-in-main'),
      loaded('windows', 'codex', [
        finding({ checkId: 'core.dev-server', title: 'Other &#64;octocat' }),
      ]),
    ]);
    const body = renderIssueBody(
      asIssue(
        toProposal({ lead: lead!, members: [lead!, other!] }, [], { ...OPTIONS, plan: fixturePlan })
      ),
      byName
    );

    expect(body).toContain(
      '- `core.dev-server` on storybookjs/mealdrop (windows, codex): `Other &#64;octocat`'
    );
    expect(body.indexOf('Plan entry `story-sort-in-main`')).toBeGreaterThan(-1);
    expect(body.indexOf('Plan entry `story-sort-in-main`')).toBeLessThan(
      body.indexOf('Also seen as:')
    );
  });

  it('keeps the steps of a normal lead to its own check and names a related probe apart', () => {
    const [lead, probe] = groupFindings([
      planRun('plan.story-sort-in-main', 'b'.repeat(40)),
      loaded('windows', 'codex', [finding({ checkId: 'plan.animation-probe' })]),
    ]);
    const cluster = { lead: lead!, members: [lead!, probe!] };
    const body = renderIssueBody(
      asIssue(toProposal(cluster, [], { ...OPTIONS, plan: fixturePlan })),
      byName
    );
    const comment = renderCommentBody(
      asComment(
        toProposal(cluster, [issueOn(lead, { number: 9, labels: ['bug'], state: 'open' })], {
          ...OPTIONS,
          plan: fixturePlan,
        })
      )
    );
    const related =
      'The related finding of the plan entry `animation-probe` comes from a probe: after the upgrade the run added `a story file src/AnimationProbe.stories.tsx with one story Fade In whose box fades in with a CSS animation of two seconds` to the project. The copy of what it added is in `animation-probe-added/` of the evidence in the artifact of the run.';

    expect(body).toMatch(/^Written from agent output/);
    expect(body).toContain('That commit holds the upgraded state, published in');
    expect(body).not.toContain('the files the probe added');
    expect(body).toContain(`\n${related}\n\nAlso seen as:`);
    expect(comment).toMatch(/^Seen again by the ecosystem QA agent on:/);
    expect(comment).toContain(`\n${related}\n\nAlso seen as:`);
  });
});
