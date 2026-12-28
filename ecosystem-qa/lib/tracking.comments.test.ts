import { describe, expect, it } from 'vitest';

import { loaded } from './fixtures.ts';
import { USD_PER_RUN } from './plan-runs.ts';
import { comment, HARNESS, HASH, input, job, PERSON, posted, result } from './tracking.fixtures.ts';
import {
  attemptOf,
  batchCommentOf,
  type BatchInput,
  batchReport,
  carriedRuns,
  chainEndComment,
  type CollectInput,
  collectOf,
  costOf,
  dryFiling,
  findingsOf,
  MAX_GROUPS_CHARACTERS,
  renderBatchComment,
  renderTrackingThread,
  resultsExpireOn,
  spentUsd,
  trackingThreadsOf,
} from './tracking.ts';

describe('renderTrackingThread and trackingThreadsOf', () => {
  const thread = renderTrackingThread({
    file: '11.0.md',
    hash: HASH,
    line: '11.0',
    version: '11.0.0-beta.3',
    planVersion: '11.0.0-beta.3',
  });
  const discussion = (number: number, body: string, author = HARNESS) => ({
    ...comment(body, author),
    number,
  });

  it('titles the discussion by the major, the plan and the version in its header', () => {
    expect(thread.title).toBe('[SB 11 QA] Dynamic sweep 11.0.md at 11.0.0-beta.3');
  });

  it('keeps the version of the header in the title when the first batch runs on another', () => {
    const later = renderTrackingThread({
      file: '11.0.md',
      hash: HASH,
      line: '11.0',
      version: '11.0.0-rc.3',
      planVersion: '11.0.0-beta.3',
    });
    expect(later.title).toBe('[SB 11 QA] Dynamic sweep 11.0.md at 11.0.0-beta.3');
    expect(later.body).toContain('first run on Storybook 11.0.0-rc.3');
  });

  it('lists the discussions the workflow wrote for the hash, oldest first', () => {
    const found = trackingThreadsOf(
      [discussion(9, thread.body), discussion(7, thread.body), discussion(8, 'unrelated')],
      HASH
    );

    expect(found.map(({ number }) => number)).toEqual([7, 9]);
  });

  it('ignores a discussion by another account, a marker below the first line, and another hash', () => {
    expect(
      trackingThreadsOf(
        [
          discussion(1, thread.body, PERSON),
          discussion(2, `Notes\n${thread.body}`),
          discussion(3, thread.body.replace(HASH, 'aaaaaaaaaaaa')),
        ],
        HASH
      )
    ).toEqual([]);
  });

  it('names the manual QA discussion of the plan in a new discussion only when it has one', () => {
    const linked = renderTrackingThread({
      file: '11.0.md',
      hash: HASH,
      line: '11.0',
      version: '11.0.0-beta.3',
      planVersion: '11.0.0-beta.3',
      manualDiscussion: 37627,
    });

    expect(linked.body).toContain('by hand are in #37627.');
    expect(thread.body).not.toContain('by hand');
    expect(trackingThreadsOf([discussion(5, linked.body)], HASH)[0]?.number).toBe(5);
  });

  it('reads a marker in a body that an edit in the browser saved with CRLF', () => {
    expect(
      trackingThreadsOf([discussion(4, thread.body.replaceAll('\n', '\r\n'))], HASH)[0]?.number
    ).toBe(4);
  });
});

describe('batchReport and renderBatchComment', () => {
  it('names the build that a batch of a build ran', () => {
    const report = batchReport(input({ build: '3435e27065c0fd8e123c0251783882de4db00c1f' }));

    expect(posted(report).body).toContain(
      '### Batch 1 of 2 on Storybook 11.0.0-beta.3, the build of commit 3435e27065c0fd8e123c0251783882de4db00c1f\n'
    );
  });

  it('renders the runs planned and lost, the dollars of each, the checks, and the findings', () => {
    const report = batchReport(input());

    expect(posted(report).body).toMatchInlineSnapshot(`
      "<!-- sb-qa-batch 3f9c2a7b10de batch=1 version=11.0.0-beta.3 runs=43900000001 -->
      <!-- sb-qa-run mealdrop/1/linux/claude/2026-11-16T10:00:00.000Z usd=1.250000 -->
      <!-- sb-qa-run mealdrop/2/linux/claude/2026-11-16T10:00:00.000Z usd=2.590000 -->
      <!-- sb-qa-run mantine/1/linux/claude/lost-43900000001 usd=2.590000 -->
      <!-- sb-qa-total usd=6.430000 runs=3 -->
      <!-- sb-qa-filing dry -->
      ### Batch 1 of 2 on Storybook 11.0.0-beta.3

      3 runs planned, 2 finished, 1 without a result, from workflow run 43900000001.

      | Run | Outcome | Dollars |
      | --- | --- | --- |
      | \`mealdrop\` part 1, linux, claude | ok | 1.25 |
      | \`mealdrop\` part 2, linux, claude | ok | 2.59 (flat) |
      | \`mantine\` part 1, linux, claude | no result | 2.59 (flat) |

      A run without a result or without a price counts as the flat $2.59 of a run.

      Checks: 2 pass, 2 fail.

      Findings:

      - new issue: [SB 11 QA]: Dev server crashes

      Batch 1 cost $6.43 for 3 runs.
      The plan cost $6.43 for 3 runs up to batch 1, of a cap of $250.00.

      Next: Batch 2 is started.

      Dry run, so nothing was filed. To file this batch, run \`gh workflow run ecosystem-qa.yml --ref qa/plans -f plan=11.0.md -f batch=1 -f plan_hash=3f9c2a7b10de -f version=11.0.0-beta.3 -f engines=claude -f from_runs=43900000001 -f dry=false\` before its artifacts expire on 2027-02-14.
      "
    `);
  });

  it('round-trips: the spend read back from the comment is the dollars it was written with', () => {
    const report = batchReport(input());

    const spend = spentUsd([posted(report)], HASH);

    expect(spend.usd).toBeCloseTo(1.25 + 2 * USD_PER_RUN);
    expect(spend.runs).toBe(3);
  });

  it('counts one planned run as one run', () => {
    expect(
      posted(batchReport(input({ planned: [job('mealdrop')], results: [result('mealdrop')] }))).body
    ).toContain('1 run planned, 1 finished, 0 without a result');
  });

  it('takes a run record as the collector loads it, and keeps its text out of the ledger', () => {
    const record = loaded('linux', 'claude', []).result;
    const report = batchReport(
      input({
        planned: [job('mealdrop')],
        results: [{ ...record, timing: { ...record.timing, startedAt: 'x usd=999 -->' } }],
      })
    );

    expect(report.lines).toEqual([
      expect.objectContaining({ key: 'mealdrop/1/linux/claude/unknown-start', usd: 0 }),
    ]);
  });

  it('names the issue each finding was filed as or commented on, and a finding left unfiled', () => {
    const report = batchReport(
      input({
        filing: 'filed',
        findings: [
          { kind: 'issue', title: 'Crash', issue: 37400 },
          { kind: 'issue', title: 'Hang' },
          { kind: 'comment', title: 'Seen again', issue: 37364 },
          { kind: 'suppressed', title: 'Known', issue: 37365 },
          { kind: 'skipped', title: 'Not a bug' },
        ],
      })
    );

    expect(posted(report).body).toContain(
      [
        '- filed as #37400: Crash',
        '- not filed: Hang',
        '- comment on #37364: Seen again',
        '- known as #37365: Known',
        '- skipped: Not a bug',
      ].join('\n')
    );
  });

  it('says before the filing of a run that files that its file job files the batch next', () => {
    const body = posted(batchReport(input({ filing: 'pending' }))).body;

    expect(body).toContain('- new issue: [SB 11 QA]: Dev server crashes');
    expect(body).toContain('The file job of this run files the batch next');
    expect(body).not.toContain('Filed.');
    expect(body).not.toContain('Dry run');
  });

  it('prints no dispatch to file results that no workflow run holds', () => {
    const body = posted(batchReport(input({ runs: [] }))).body;

    expect(body).not.toContain('gh workflow run');
    expect(body).toContain('Dry run of local results');
  });

  it('mentions nobody that a finding title names', () => {
    const body = posted(
      batchReport(input({ findings: [{ kind: 'issue', title: 'Broken with @someone/pkg' }] }))
    ).body;

    expect(body).not.toMatch(/@someone/);
  });

  it('finds the comment it wrote for the same batch, version and runs, to edit it', () => {
    const report = batchReport(input());
    const mine = posted(report);
    const others = [posted(report, PERSON), posted(batchReport(input({ runs: ['43900000002'] })))];

    expect(batchCommentOf([...others, mine], report)).toBe(mine);
    expect(batchCommentOf(others.slice(0, 1), report)).toBeUndefined();
  });
});

describe('spentUsd', () => {
  const first = batchReport(input());

  it('counts a run once when the batch is collected again into another comment', () => {
    const planned = [job('mealdrop'), job('mealdrop', 2)];
    const once = batchReport(input({ planned }));
    const again = batchReport(input({ planned, runs: ['43900000001', '43900000009'] }));
    const spend = spentUsd([posted(once), posted(again)], HASH);

    expect(spend.runs).toBe(2);
    expect(spend.usd).toBeCloseTo(1.25 + USD_PER_RUN);
  });

  it('counts both runs when the batch runs a second time', () => {
    const second = batchReport(
      input({
        runs: ['43900000002'],
        planned: [job('mealdrop')],
        results: [result('mealdrop', { usd: 2, startedAt: '2026-11-17T09:00:00Z' })],
      })
    );

    expect(spentUsd([posted(first), posted(second)], HASH).usd).toBeCloseTo(
      1.25 + 2 * USD_PER_RUN + 2
    );
  });

  it('counts a run once when the comment of the batch is written again from the same results', () => {
    expect(spentUsd([posted(first)], HASH, first).usd).toBeCloseTo(1.25 + 2 * USD_PER_RUN);
  });

  it('keeps the runs of an earlier report of the batch that a job run again replaced', () => {
    const rerun = batchReport(
      input({
        results: [
          ...input().results,
          result('mantine', { usd: 4, startedAt: '2026-11-16T12:00:00Z' }),
        ],
      })
    );
    const earlier = posted(first);
    const rewritten = comment(
      renderBatchComment(rerun, {
        spend: spentUsd([earlier], HASH, rerun),
        cost: costOf([earlier], rerun),
        capUsd: 250,
        next: { stop: 'x' },
        expiresOn: '2027-02-14',
        carried: carriedRuns(earlier, rerun),
        short: false,
      })
    );
    const total = 1.25 + 2 * USD_PER_RUN + 4;

    expect(carriedRuns(earlier, rerun)).toEqual([
      { key: 'mantine/1/linux/claude/lost-43900000001', usd: USD_PER_RUN },
    ]);
    expect(spentUsd([earlier], HASH, rerun).usd).toBeCloseTo(total);
    expect(spentUsd([rewritten], HASH).usd).toBeCloseTo(total);
    expect(rewritten.body).toContain('The spend also counts 1 run of an earlier report');
  });

  it('ignores a comment by another account', () => {
    const forged = posted(batchReport(input({ runs: ['1'] })), PERSON);

    expect(spentUsd([forged], HASH)).toEqual({
      usd: 0,
      runs: 0,
      held: { usd: 0, runs: 0 },
      written: { usd: 0, runs: 0 },
      batches: [],
      started: [],
      unreadable: [],
    });
  });

  it('names a comment of the workflow whose first line is not the hidden line of a batch of the plan', () => {
    const buried = comment(`Copied:\n${posted(batchReport(input({ runs: ['2'] }))).body}`);
    const otherPlan = comment(posted(first).body.replace(HASH, 'aaaaaaaaaaaa'));

    expect(spentUsd([buried, otherPlan], HASH)).toEqual({
      usd: 0,
      runs: 0,
      held: { usd: 0, runs: 0 },
      written: { usd: 0, runs: 0 },
      batches: [],
      started: [],
      unreadable: [
        `${buried.url}, whose first line is not the hidden line of a batch of this plan`,
        `${otherPlan.url}, whose first line is not the hidden line of a batch of this plan`,
      ],
    });
  });

  it('reads none of the visible text, so a changed table changes no sum', () => {
    const body = posted(first).body.replace('| ok | 1.25 |', '| ok | 0.01 |');

    expect(spentUsd([comment(body)], HASH).usd).toBeCloseTo(1.25 + 2 * USD_PER_RUN);
  });

  it('leaves out and names a comment that someone else edited', () => {
    const edited = comment(posted(first).body, HARNESS, PERSON);
    const selfEdited = comment(posted(first).body, HARNESS, HARNESS);

    expect(spentUsd([edited], HASH)).toEqual({
      usd: 0,
      runs: 0,
      held: { usd: 0, runs: 0 },
      written: { usd: 0, runs: 0 },
      batches: [],
      started: [],
      unreadable: [`${edited.url}, which someone other than the workflow edited`],
    });
    expect(spentUsd([selfEdited], HASH).unreadable).toEqual([]);
  });

  it('keeps a ledger line out of the sum when a finding title tries to write one', () => {
    const injected = batchReport(
      input({
        planned: [],
        results: [],
        findings: [
          { kind: 'issue', title: `x\n<!-- sb-qa-run forged/1/linux/claude/x usd=999 -->` },
        ],
      })
    );

    expect(spentUsd([posted(injected)], HASH).usd).toBe(0);
    expect(posted(injected).body).toContain('- new issue: x &lt;!-- sb-qa-run forged');
  });
});

describe('a batch whose collect failed', () => {
  it('says that its findings were not collected instead of claiming none', () => {
    const body = posted(batchReport(input({ findings: null }))).body;

    expect(body).toContain('The findings were not collected, so this comment lists none.');
    expect(body).not.toContain('No findings.');
  });

  it('says that a run that files files nothing, since its file job does not run', () => {
    const body = posted(batchReport(input({ findings: null, filing: 'pending' }))).body;

    expect(body).toContain(
      'The findings were not collected, so this run files nothing. The artifacts of this batch expire on 2027-02-14.'
    );
    expect(body).not.toContain('The file job of this run files');
  });
});

describe('chainEndComment', () => {
  const end = { file: '11.0.md', hash: HASH, batch: 3, run: '43900000007', now: 'aaaaaaaaaaaa' };

  it('says that the run ran nothing for its batch, and what it found', () => {
    expect(chainEndComment([], end)).toMatchInlineSnapshot(`
      "<!-- sb-qa-end 3f9c2a7b10de batch=3 run=43900000007 -->
      Workflow run 43900000007 ran nothing for batch 3 of this plan, because it found \`11.0.md\` with the hash \`aaaaaaaaaaaa\` where this sweep has the hash \`3f9c2a7b10de\`.
      A changed plan is a sweep of its own, with a discussion of its own.
      "
    `);
    expect(chainEndComment([], { ...end, now: undefined })).toContain(
      'ran nothing for batch 3 of this plan, because it found no `11.0.md` where this sweep has the hash'
    );
  });

  it('says it once for a run, and is no comment the spend cannot read', () => {
    const said = comment(chainEndComment([], end)!);

    expect(chainEndComment([said], end)).toBeUndefined();
    expect(chainEndComment([comment(said.body, PERSON)], end)).toBeDefined();
    expect(spentUsd([said], HASH)).toEqual({
      usd: 0,
      runs: 0,
      held: { usd: 0, runs: 0 },
      written: { usd: 0, runs: 0 },
      batches: [],
      started: [],
      unreadable: [],
    });
  });
});

describe('the last line of a batch comment', () => {
  const lastLine = (overrides: Partial<BatchInput>, expiresOn?: string) =>
    renderBatchComment(batchReport(input(overrides)), {
      spend: spentUsd([], HASH),
      cost: costOf([], batchReport(input(overrides))),
      capUsd: 250,
      next: { start: 2 },
      expiresOn,
      carried: [],
      short: false,
    })
      .trimEnd()
      .split('\n')
      .at(-1);

  it('says Filed only when every new issue was filed', () => {
    const filed = { kind: 'issue', title: 'Crash', issue: 37400 } as const;
    const unfiled = { kind: 'issue', title: 'Hang' } as const;

    expect(lastLine({ filing: 'filed', findings: [filed] }, '2027-02-14')).toBe(
      'Filed. The artifacts of this batch expire on 2027-02-14.'
    );
    expect(lastLine({ filing: 'filed', findings: [filed, unfiled] }, '2027-02-14')).toBe(
      '1 new issue was not filed, and the log of the file job says why. The artifacts of this batch expire on 2027-02-14.'
    );
    expect(lastLine({ filing: 'filed', findings: [unfiled, unfiled] })).toBe(
      '2 new issues were not filed, and the log of the file job says why.'
    );
  });

  it('says that the filing did not finish after a failed file step, also for a comment on a known issue', () => {
    const known = { kind: 'comment', title: 'Seen again', issue: 37490 } as const;
    const filed = { kind: 'issue', title: 'Crash', issue: 37400 } as const;

    expect(lastLine({ filing: 'failed', findings: [known] }, '2027-02-14')).toBe(
      'The filing did not finish, and the log of the file job says what was not filed. The artifacts of this batch expire on 2027-02-14.'
    );
    expect(lastLine({ filing: 'failed', findings: [filed] })).toBe(
      'The filing did not finish, and the log of the file job says what was not filed.'
    );
  });

  it.each(['filed', 'failed'] as const)(
    'says that nothing was filed when the findings of a %s batch were not collected',
    (filing) => {
      expect(lastLine({ filing, findings: null })).toBe(
        'The findings were not collected, so nothing was filed.'
      );
    }
  );

  it('names no day of expiry when the runs hold no result artifact', () => {
    expect(lastLine({})).toBe(
      'Dry run, so nothing was filed, and workflow run 43900000001 holds no result artifact to file.'
    );
    expect(lastLine({ filing: 'pending' })).toBe(
      'The file job of this run files the batch next and then names each issue here.'
    );
  });
});

describe('the filing line of a dry run', () => {
  const sweep = (overrides: Partial<CollectInput> = {}): CollectInput => ({
    ref: 'valentin/tier1-catalog',
    version: '11.0.0-beta.3',
    fromRuns: undefined,
    runId: '43846197088',
    groups: undefined,
    plan: undefined,
    ...overrides,
  });

  it('files a sweep with the static sweep workflow, its branch, version and run, and with dry set to false', () => {
    expect(dryFiling(collectOf(sweep()), '2027-02-14')).toBe(
      'Dry run, so nothing was filed. To file this sweep, run `gh workflow run ecosystem-qa-static.yml --ref valentin/tier1-catalog -f version=11.0.0-beta.3 -f from_runs=43846197088 -f dry=false` before its artifacts expire on 2027-02-14.'
    );
  });

  it('files a sweep of a build with that build in place of the version', () => {
    expect(
      dryFiling(
        collectOf(sweep({ build: '3435e27065c0fd8e123c0251783882de4db00c1f' })),
        '2027-02-14'
      )
    ).toBe(
      'Dry run, so nothing was filed. To file this sweep, run `gh workflow run ecosystem-qa-static.yml --ref valentin/tier1-catalog -f build=3435e27065c0fd8e123c0251783882de4db00c1f -f from_runs=43846197088 -f dry=false` before its artifacts expire on 2027-02-14.'
    );
  });

  it('repeats the groups document of a sweep as one shell word, in a code span that a backtick in it cannot end', () => {
    const groups = '{"groups":[{"fingerprints":["a"],"skip":"it\'s `next` only"}]}';

    expect(dryFiling(collectOf(sweep({ groups })), '2027-02-14')).toBe(
      'Dry run, so nothing was filed. To file this sweep, run `` gh workflow run ecosystem-qa-static.yml --ref valentin/tier1-catalog -f version=11.0.0-beta.3 -f \'groups={"groups":[{"fingerprints":["a"],"skip":"it\'\\\'\'s `next` only"}]}\' -f from_runs=43846197088 -f dry=false `` before its artifacts expire on 2027-02-14.'
    );
  });

  it('quotes a branch name that a shell reads as more than one word, in a code span that its backtick cannot end', () => {
    expect(dryFiling(collectOf(sweep({ ref: "qa/x;echo${IFS}hi;#`@o'<img>" })), '2027-02-14')).toBe(
      "Dry run, so nothing was filed. To file this sweep, run `` gh workflow run ecosystem-qa-static.yml --ref 'qa/x;echo${IFS}hi;#`@o'\\''<img>' -f version=11.0.0-beta.3 -f from_runs=43846197088 -f dry=false `` before its artifacts expire on 2027-02-14."
    );
  });

  it('carries the grouping that the model wrote over several lines as one compact shell word', () => {
    const groups = JSON.stringify(
      { groups: [{ members: ['a', 'b'], existingIssue: 20 }, { members: ['c'] }] },
      null,
      2
    );

    expect(dryFiling(collectOf(sweep({ groups })), '2027-02-14')).toContain(
      `-f 'groups={"groups":[{"members":["a","b"],"existingIssue":20},{"members":["c"]}]}' -f from_runs=43846197088 -f dry=false`
    );
  });

  it('leaves a grouping too large for a dispatch out of the command and says that the filing groups again', () => {
    const members = Array.from({ length: 2000 }, (_, index) => ({
      members: [index.toString(16).padStart(16, '0')],
    }));
    const groups = JSON.stringify({ groups: members });

    expect(groups.length).toBeGreaterThan(MAX_GROUPS_CHARACTERS);
    expect(dryFiling(collectOf(sweep({ groups })), '2027-02-14')).toBe(
      `Dry run, so nothing was filed. To file this sweep, run \`gh workflow run ecosystem-qa-static.yml --ref valentin/tier1-catalog -f version=11.0.0-beta.3 -f from_runs=43846197088 -f dry=false\` before its artifacts expire on 2027-02-14. The grouping of this run has ${groups.length} characters, more than the ${MAX_GROUPS_CHARACTERS} a dispatch can pass, so the filing groups the findings again and silences nothing as like-known.`
    );
  });

  it('names the runs a run collected with from_runs, not the run itself', () => {
    expect(
      dryFiling(collectOf(sweep({ fromRuns: '43900000002,43900000001' })), '2027-02-14')
    ).toContain('-f from_runs=43900000001,43900000002 -f dry=false');
  });

  it('prints the dispatch of the comment of the batch for a batch of a plan, with the grouping that skipped a finding', () => {
    const groups = '{"groups":[{"fingerprints":["a"],"skip":"a test of the repo"}]}';
    const batch = input({
      planned: [{ ...job('mantine'), engine: 'codex' }, job('mealdrop')],
      groups,
    });
    const comment = renderBatchComment(batchReport(batch), {
      spend: spentUsd([], HASH),
      cost: costOf([], batchReport(batch)),
      capUsd: 250,
      next: { start: 2 },
      expiresOn: '2027-02-14',
      carried: [],
      short: false,
    });
    const summary = dryFiling(
      collectOf({
        ref: batch.ref,
        version: batch.version,
        fromRuns: undefined,
        runId: batch.runs[0],
        groups,
        plan: { scope: { ...batch.plan, batch: batch.batch }, planned: batch.planned },
      }),
      '2027-02-14'
    );

    expect(summary).toContain(`-f engines=claude,codex -f 'groups=${groups}' -f from_runs=`);
    expect(comment.trimEnd().split('\n').at(-1)).toBe(summary);
  });

  it('prints no dispatch for local results, nor for runs that hold no result artifact', () => {
    expect(dryFiling(collectOf(sweep({ runId: undefined })), '2027-02-14')).toBe(
      'Dry run of local results, so nothing was filed, and no workflow run holds them to file.'
    );
    expect(dryFiling(collectOf(sweep()), undefined)).toBe(
      'Dry run, so nothing was filed, and workflow run 43846197088 holds no result artifact to file.'
    );
  });
});

describe('resultsExpireOn', () => {
  it('is the day the first result artifact with a date expires, whatever the other artifacts say', () => {
    expect(
      resultsExpireOn([
        { name: 'qa-proposals', expires_at: '2026-11-20T08:00:00Z' },
        { name: 'qa-result-primer-react-linux-claude-part-1', expires_at: null },
        { name: 'qa-result-mealdrop-linux-claude-part-2', expires_at: '2026-11-30T23:30:00Z' },
        { name: 'qa-result-mantine-linux-claude-part-1', expires_at: '2026-11-29T10:00:00Z' },
      ])
    ).toBe('2026-11-29');
  });

  it('has no day when the runs hold no result artifact', () => {
    expect(
      resultsExpireOn([{ name: 'qa-proposals', expires_at: '2026-11-20T08:00:00Z' }])
    ).toBeUndefined();
  });
});

describe('findingsOf', () => {
  it('names the filed issue of a new issue, and the known issue of a comment or a suppressed finding', () => {
    expect(
      findingsOf(
        [
          { kind: 'issue', title: 'Crash', fingerprint: 'a' },
          { kind: 'issue', title: 'Hang', fingerprint: 'b' },
          { kind: 'comment', title: 'Seen again', existingIssue: 37364 },
          { kind: 'suppressed', title: 'Known', existingIssue: 37365 },
          { kind: 'skipped', title: 'Not a bug' },
        ],
        new Map([['a', 37400]])
      )
    ).toEqual([
      { kind: 'issue', title: 'Crash', issue: 37400 },
      { kind: 'issue', title: 'Hang' },
      { kind: 'comment', title: 'Seen again', issue: 37364 },
      { kind: 'suppressed', title: 'Known', issue: 37365 },
      { kind: 'skipped', title: 'Not a bug' },
    ]);
  });
});

describe('attemptOf', () => {
  it('is the attempt of the run that reports its own batch, and 1 for a collect of other runs', () => {
    const env = { GITHUB_RUN_ID: '43900000002', GITHUB_RUN_ATTEMPT: '3' };

    expect(attemptOf(['43900000002'], env)).toBe(3);
    expect(attemptOf(['43900000001'], env)).toBe(1);
    expect(attemptOf(['43900000001', '43900000002'], env)).toBe(1);
    expect(attemptOf(['43900000002'], { GITHUB_RUN_ID: '43900000002' })).toBe(1);
  });
});
