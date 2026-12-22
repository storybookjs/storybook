import { describe, expect, it } from 'vitest';

import { asIssue, ENTRY, finding, issueOn, loaded, metadata, single, VERSION } from './fixtures.ts';
import { byName, issueFor, OPTIONS } from './proposals.fixtures.ts';
import {
  type Cluster,
  groupFindings,
  hitsFor,
  type IssueHit,
  openHit,
  openIssueOf,
  type QaIssue,
  renderCommentBody,
  renderIssueBody,
  toProposal,
} from './proposals.ts';

describe('hitsFor', () => {
  const issue = (number: number, body: string, comments: string[] = []): QaIssue => ({
    number,
    title: `Issue ${number}`,
    body,
    comments,
    labels: ['internal-qa'],
    state: 'open',
  });

  it('returns only the issues whose metadata carries the fingerprint, alone or in a list', () => {
    const issues = [
      issue(1, metadata('0123456789abcdef')),
      issue(2, metadata('fedcba9876543210')),
      issue(3, `Bug report\n\n${metadata('1111111111111111', '0123456789abcdef')}\n`),
    ];

    expect(hitsFor(issues, ['0123456789abcdef']).map((hit) => hit.issue.number)).toEqual([1, 3]);
  });

  it('finds an issue by a fingerprint that only one of its comments carries', () => {
    const issues = [
      issue(1, metadata('fedcba9876543210'), [
        'no metadata here',
        `Seen again\n\n${metadata('2222222222222222', '0123456789abcdef')}`,
      ]),
      issue(2, metadata('1111111111111111')),
    ];

    expect(hitsFor(issues, ['0123456789abcdef']).map((hit) => hit.issue.number)).toEqual([1]);
  });

  it('does not count a fingerprint in the text above the metadata block', () => {
    const quoted = [
      '```text',
      'Same as 0123456789abcdef, see below.',
      metadata('0123456789abcdef'),
      '```',
      '',
      metadata('fedcba9876543210'),
    ].join('\n');

    expect(hitsFor([issue(1, quoted)], ['0123456789abcdef'])).toEqual([]);
    expect(hitsFor([issue(1, quoted)], ['fedcba9876543210'])).toHaveLength(1);
  });
});

describe('openHit', () => {
  const hit = (number: number, state: IssueHit['state']): IssueHit => ({
    number,
    labels: ['internal-qa'],
    state,
  });

  it('does not count a closed issue as filed', () => {
    expect(openHit([hit(7, 'closed')])).toBeUndefined();
  });

  it('returns the open issue when a closed one exists too', () => {
    expect(openHit([hit(7, 'closed'), hit(12, 'open')])?.number).toBe(12);
  });
});

describe('groupFindings', () => {
  it('merges the same failure from different os and engine runs into one proposal', () => {
    const windowsCodex = loaded('windows', 'codex', [
      finding({
        errorText: 'Error: watcher closed at C:\\a\\mealdrop\\node_modules\\x\\watch.js:12:7',
      }),
    ]);
    const linuxClaude = loaded('linux', 'claude', [
      finding(),
      finding({ checkId: 'build.static', title: 'Build fails', errorText: 'ENOSPC' }),
    ]);

    const proposals = groupFindings([windowsCodex, linuxClaude]).map((group) =>
      asIssue(toProposal(single(group), [], OPTIONS))
    );

    expect(proposals).toHaveLength(2);
    const hmr = proposals.find((proposal) => proposal.title.includes('sidebar'))!;
    expect(hmr.sources.map((source) => `${source.os}/${source.engine}`)).toEqual([
      'linux/claude',
      'windows/codex',
    ]);
    expect(hmr.labels).toEqual(['bug', 'internal-qa', 'upgrade:11.0']);
    expect(hmr.evidence).toEqual([
      { name: 'hmr.png', localPath: 'results/mealdrop/linux/claude/evidence/hmr.png', bytes: 0 },
      { name: 'hmr.gif', localPath: 'results/mealdrop/linux/claude/evidence/hmr.gif', bytes: 0 },
      { name: 'dev.log', localPath: 'results/mealdrop/linux/claude/evidence/dev.log', bytes: 0 },
    ]);
    const body = renderIssueBody(hmr, byName);
    expect(body).toContain(`https://github.com/storybookjs/mealdrop/tree/${'b'.repeat(40)}`);
    expect(body).toMatch(/os: linux, windows\nengine: claude, codex/);
  });

  it('merges the same failure from an owned and a tier 1 project into one group', () => {
    const owned = loaded('linux', 'claude', [finding()]);
    const fork = loaded('linux', 'claude', [finding()]);
    fork.result = {
      ...fork.result,
      request: {
        ...fork.result.request,
        entry: {
          ...ENTRY,
          id: 'twenty',
          repo: 'twentyhq/twenty',
          class: 'tier1',
          pushTo: 'storybook-tmp/twenty',
        },
      },
    };

    expect(groupFindings([owned, fork])).toHaveLength(1);
  });

  it('labels a finding windows only when every run that saw it was on Windows', () => {
    const windowsOnly = finding({ windowsOnly: true });
    const [onWindows] = groupFindings([loaded('windows', 'claude', [windowsOnly])]);
    const [alsoOnLinux] = groupFindings([
      loaded('windows', 'claude', [windowsOnly]),
      loaded('linux', 'claude', [windowsOnly]),
    ]);

    expect(issueFor(onWindows).labels).toContain('windows');
    expect(issueFor(alsoOnLinux).labels).not.toContain('windows');
  });
});

describe('toProposal', () => {
  const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);

  it('suppresses a finding whose fingerprint is on a qa:known issue', () => {
    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 7, labels: ['bug', 'qa:known'], state: 'open' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 7 });
  });

  it('turns any other hit into a comment on that issue', () => {
    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 9, labels: ['bug'], state: 'open' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 9 });
    expect(proposal.kind === 'comment' && renderCommentBody(proposal)).toContain(
      `fingerprint: ${group!.fingerprint}`
    );
  });

  it('falls back to the run record when the captured system info is empty', () => {
    const [empty] = groupFindings([{ ...loaded('linux', 'claude', [finding()]), systemInfo: '' }]);
    const proposal = toProposal(single(empty), [], OPTIONS);

    expect(proposal.kind === 'issue' && proposal.system).toContain('OS: linux');
  });

  it('comments on the open issue when a closed one has the same fingerprint', () => {
    const proposal = toProposal(
      single(group),
      [
        issueOn(group, { number: 9, labels: ['bug'], state: 'closed' }),
        issueOn(group, { number: 12, labels: ['bug'], state: 'open' }),
      ],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 12 });
  });

  it('files a bug that came back as a new issue linked to the closed one', () => {
    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 9, labels: ['bug'], state: 'closed' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
    expect(proposal.kind === 'issue' && renderIssueBody(proposal, (name) => name)).toContain(
      'Seen before as #9, which is closed; this run saw it again.'
    );
  });

  it('keeps a qa:known suppression even when that issue is closed', () => {
    const proposal = toProposal(
      single(group),
      [issueOn(group, { number: 7, labels: ['bug', 'qa:known'], state: 'closed' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 7 });
  });

  it('neutralises the title and keeps the finding as the agent wrote it', () => {
    const [mention] = groupFindings([
      loaded('linux', 'claude', [finding({ title: 'Ask @someone' })]),
    ]);

    expect(issueFor(mention).title).toBe('[SB 11 QA]: Ask `@someone`');
    expect(issueFor(mention).finding.title).toBe('Ask @someone');
  });

  it('proposes an issue titled for the target major when nothing matches', () => {
    const proposal = issueFor(group);

    expect(proposal.title).toBe('[SB 11 QA]: New story export never reaches the sidebar');
    expect(proposal.milestone).toBe('11');
    expect(proposal.assetDir).toBe(`assets/${VERSION}/${group!.fingerprint}`);
  });
});

describe('toProposal of a build', () => {
  const commit = '3435e27065c0fd8e123c0251783882de4db00c1f';
  const run = loaded('linux', 'claude', [finding()]);
  const [group] = groupFindings([
    { ...run, result: { ...run.result, request: { ...run.result.request, build: commit } } },
  ]);

  it('names the build where the issue names its version, and files it on the line of the build', () => {
    const proposal = issueFor(group);
    const cycle = `${VERSION}-build-${commit.slice(0, 10)}`;

    expect(proposal.sources.map(({ version }) => version)).toEqual([cycle]);
    expect(proposal.assetDir).toBe(`assets/${cycle}/${group!.fingerprint}`);
    expect(proposal.labels).toContain('upgrade:11.0');
    expect(proposal.title).toBe('[SB 11 QA]: New story export never reaches the sidebar');
  });
});

describe('toProposal for a cluster', () => {
  const [hmr, build] = groupFindings([
    loaded('linux', 'claude', [finding()]),
    loaded('windows', 'codex', [
      finding({
        checkId: 'build.static',
        title: 'Build fails @someone\n### Injected <!-- x',
        errorText: 'ENOSPC',
      }),
    ]),
  ]);
  const cluster = (existingIssue?: number): Cluster => ({
    lead: hmr!,
    members: [hmr!, build!],
    ...(existingIssue !== undefined ? { existingIssue } : {}),
  });
  const similar = (number: number, labels: string[], state: 'open' | 'closed') =>
    issueOn(undefined, { number, labels, state });

  const onBoth = (number: number, labels: string[], state: 'open' | 'closed') => ({
    ...issueOn(hmr, { number, labels, state }),
    body: metadata(hmr!.fingerprint, build!.fingerprint),
  });

  it('does not silence a lead that is on no issue because another member is on a qa:known issue', () => {
    const proposal = toProposal(
      cluster(),
      [issueOn(build, { number: 7, labels: ['qa:known'], state: 'closed' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 7 });
  });

  it('suppresses a cluster when every member is on a qa:known issue', () => {
    const proposal = toProposal(cluster(), [onBoth(7, ['qa:known'], 'closed')], OPTIONS);

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 7, reason: 'known' });
  });

  it('files nothing for a cluster a person skipped, even with a member on an open issue', () => {
    const proposal = toProposal(
      { ...cluster(), skip: 'off by default for this framework' },
      [issueOn(build, { number: 7, labels: ['bug'], state: 'open' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({
      kind: 'skipped',
      reason: 'off by default for this framework',
    });
    expect(proposal.related).toHaveLength(1);
  });

  it('names the members a suppressed cluster silences along with its lead', () => {
    const proposal = toProposal(cluster(), [onBoth(7, ['qa:known'], 'open')], OPTIONS);

    expect(proposal.kind).toBe('suppressed');
    expect(proposal.related.map(({ fingerprint, checkId }) => ({ fingerprint, checkId }))).toEqual([
      { fingerprint: build!.fingerprint, checkId: 'build.static' },
    ]);
  });

  it('comments on an open exact hit before an open similar issue', () => {
    const proposal = toProposal(
      cluster(20),
      [similar(20, ['bug'], 'open'), issueOn(build, { number: 9, labels: ['bug'], state: 'open' })],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 9 });
  });

  it('comments on a similar qa:known issue instead of suppressing the cluster', () => {
    const proposal = toProposal(cluster(20), [similar(20, ['bug', 'qa:known'], 'open')], OPTIONS);

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 20 });
  });

  it('files a new issue linked to a closed similar issue', () => {
    const proposal = toProposal(cluster(20), [similar(20, ['bug'], 'closed')], OPTIONS);

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 20 });
  });

  it('silences a cluster like an issue closed as not planned with qa:known, and names that issue', () => {
    const proposal = toProposal(cluster(20), [similar(20, ['bug', 'qa:known'], 'closed')], OPTIONS);

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 20, reason: 'like-known' });
    expect(proposal.related.map(({ fingerprint }) => fingerprint)).toEqual([build!.fingerprint]);
  });

  it('files a new issue that names an issue closed as not planned with qa:known when no person reviewed the link', () => {
    const proposal = asIssue(
      toProposal(cluster(20), [similar(20, ['bug', 'qa:known'], 'closed')], {
        ...OPTIONS,
        unreviewedGrouping: true,
      })
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 20 });
    expect(renderIssueBody(proposal, () => null)).toContain('Seen before as #20, which is closed');
  });

  it('files a new issue linked to a similar qa:known issue that was closed as completed', () => {
    const proposal = toProposal(
      cluster(20),
      [{ ...similar(20, ['bug', 'qa:known'], 'closed'), completedAt: '2026-11-01T10:00:00Z' }],
      OPTIONS
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 20 });
  });

  it('files a new issue when the grouping links nothing, whatever qa:known issues exist', () => {
    const proposal = toProposal(cluster(), [similar(20, ['bug', 'qa:known'], 'closed')], OPTIONS);

    expect(proposal.kind).toBe('issue');
    expect(proposal).not.toHaveProperty('previousIssue');
  });

  it('takes the finding from the lead and the sources from every member', () => {
    const proposal = asIssue(toProposal(cluster(), [], OPTIONS));

    expect(proposal.fingerprint).toBe(hmr!.fingerprint);
    expect(proposal.title).toBe('[SB 11 QA]: New story export never reaches the sidebar');
    expect(proposal.sources.map((source) => `${source.os}/${source.engine}`)).toEqual([
      'linux/claude',
      'windows/codex',
    ]);
    expect(proposal.related).toEqual([
      {
        fingerprint: build!.fingerprint,
        checkId: 'build.static',
        title: '`Build fails @someone ### Injected <!-- x`',
        sources: [expect.objectContaining({ os: 'windows', engine: 'codex' })],
      },
    ]);
  });

  it('lists the other members inline with a neutralised title in the issue and the comment', () => {
    const line =
      'Also seen as:\n\n- `build.static` on storybookjs/mealdrop (windows, codex): `Build fails @someone ### Injected <!-- x`\n';
    const comment = toProposal(
      cluster(),
      [issueOn(hmr, { number: 9, labels: ['bug'], state: 'open' })],
      OPTIONS
    );

    expect(renderIssueBody(asIssue(toProposal(cluster(), [], OPTIONS)), byName)).toContain(
      `windows, codex (gpt-5.4), sandbox none\n\n${line}`
    );
    expect(comment.kind === 'comment' && renderCommentBody(comment)).toContain(line);
  });

  it('names every member fingerprint in the metadata so a later sweep finds the issue by any', () => {
    const body = renderIssueBody(asIssue(toProposal(cluster(), [], OPTIONS)), byName);

    expect(body).toContain(
      `fingerprint: ${hmr!.fingerprint}\nfingerprints: ${hmr!.fingerprint}, ${build!.fingerprint}\n`
    );
  });

  it('renders a single-member cluster without related findings or a fingerprint list', () => {
    const body = renderIssueBody(issueFor(hmr), byName);

    expect(body).not.toContain('Also seen as');
    expect(body).not.toContain('fingerprints:');
  });
});

describe('toProposal with the publish date of the tested version', () => {
  const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);
  const PUBLISHED = '2026-11-03T19:32:47Z';
  const closed = (number: number, completedAt?: string, labels = ['bug']) => ({
    ...issueOn(group, { number, labels, state: 'closed' }),
    ...(completedAt ? { completedAt } : {}),
  });

  it('suppresses a bug whose issue was closed as completed after the version was published', () => {
    const proposal = toProposal(single(group), [closed(9, '2026-11-05T10:00:00Z')], {
      ...OPTIONS,
      publishedAt: PUBLISHED,
    });

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 9, reason: 'fixed-later' });
  });

  it('files a bug again that came back after a fix the version already had', () => {
    const proposal = toProposal(single(group), [closed(9, '2026-11-01T10:00:00Z')], {
      ...OPTIONS,
      publishedAt: PUBLISHED,
    });

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
  });

  it('files a bug again that came back after a fix the version already had, although its issue kept qa:known', () => {
    const proposal = toProposal(
      single(group),
      [closed(9, '2026-11-01T10:00:00Z', ['bug', 'qa:known'])],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
  });

  it('suppresses a bug as fixed later whose issue kept qa:known and was fixed after the version was published', () => {
    const proposal = toProposal(
      single(group),
      [closed(9, '2026-11-05T10:00:00Z', ['bug', 'qa:known'])],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 9, reason: 'fixed-later' });
  });

  it('files a bug again whose issue was not closed as completed', () => {
    const proposal = toProposal(single(group), [closed(9)], {
      ...OPTIONS,
      publishedAt: PUBLISHED,
    });

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
  });

  it('files a bug again when the publish date is unknown', () => {
    const proposal = toProposal(single(group), [closed(9, '2026-11-05T10:00:00Z')], OPTIONS);

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
  });

  it('comments on a similar issue that was fixed after the version was published, and says so', () => {
    const proposal = toProposal(
      { ...single(group), existingIssue: 20 },
      [
        {
          ...issueOn(undefined, { number: 20, labels: ['bug'], state: 'closed' }),
          completedAt: '2026-11-05T10:00:00Z',
        },
      ],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 20, reason: 'fixed-later' });
    expect(proposal.kind === 'comment' && renderCommentBody(proposal)).toMatch(
      new RegExp(`^This issue was fixed after ${VERSION.replaceAll('.', '\\.')} was published`)
    );
  });

  it('files a new issue linked to a similar issue that was closed before the version was published', () => {
    const proposal = toProposal(
      { ...single(group), existingIssue: 20 },
      [
        {
          ...issueOn(undefined, { number: 20, labels: ['bug'], state: 'closed' }),
          completedAt: '2026-11-01T10:00:00Z',
        },
      ],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 20 });
  });

  it('comments on the fixed issue when only one member of a group is on it', () => {
    const [fixedOne, newOne] = groupFindings([
      loaded('linux', 'claude', [
        finding(),
        finding({ checkId: 'build.static', title: 'Build fails', errorText: 'ENOSPC' }),
      ]),
    ]);
    const proposal = toProposal(
      { lead: newOne!, members: [newOne!, fixedOne!] },
      [
        {
          ...issueOn(fixedOne, { number: 9, labels: ['bug'], state: 'closed' }),
          completedAt: '2026-11-05T10:00:00Z',
        },
      ],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'comment', existingIssue: 9, reason: 'fixed-later' });
    expect(proposal.fingerprint).toBe(newOne!.fingerprint);
  });

  it('files a new issue that names a similar issue fixed after the version when no person reviewed the link', () => {
    const proposal = asIssue(
      toProposal(
        { ...single(group), existingIssue: 20 },
        [
          {
            ...issueOn(undefined, { number: 20, labels: ['bug'], state: 'closed' }),
            completedAt: '2026-11-05T10:00:00Z',
          },
        ],
        { ...OPTIONS, publishedAt: PUBLISHED, unreviewedGrouping: true }
      )
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 20 });
    expect(renderIssueBody(proposal, () => null)).toContain('Seen before as #20, which is closed');
  });

  it('files a new issue that names the fixed issue of one member when no person reviewed the grouping', () => {
    const [fixedOne, newOne] = groupFindings([
      loaded('linux', 'claude', [
        finding(),
        finding({ checkId: 'build.static', title: 'Build fails', errorText: 'ENOSPC' }),
      ]),
    ]);
    const proposal = toProposal(
      { lead: newOne!, members: [newOne!, fixedOne!] },
      [
        {
          ...issueOn(fixedOne, { number: 9, labels: ['bug'], state: 'closed' }),
          completedAt: '2026-11-05T10:00:00Z',
        },
      ],
      { ...OPTIONS, publishedAt: PUBLISHED, unreviewedGrouping: true }
    );

    expect(proposal).toMatchObject({ kind: 'issue', previousIssue: 9 });
    expect(proposal.fingerprint).toBe(newOne!.fingerprint);
  });

  it('suppresses a bug whose own issue was fixed after the version also when no person reviewed the grouping', () => {
    const proposal = toProposal(single(group), [closed(9, '2026-11-05T10:00:00Z')], {
      ...OPTIONS,
      publishedAt: PUBLISHED,
      unreviewedGrouping: true,
    });

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 9, reason: 'fixed-later' });
  });

  it('suppresses a later fix before commenting on an open similar issue', () => {
    const proposal = toProposal(
      { ...single(group), existingIssue: 20 },
      [
        issueOn(undefined, { number: 20, labels: ['bug'], state: 'open' }),
        closed(9, '2026-11-05T10:00:00Z'),
      ],
      { ...OPTIONS, publishedAt: PUBLISHED }
    );

    expect(proposal).toMatchObject({ kind: 'suppressed', existingIssue: 9, reason: 'fixed-later' });
  });
});

describe('toProposal for a fingerprint that only a comment of the harness carries', () => {
  const [group] = groupFindings([loaded('linux', 'claude', [finding()])]);
  const PUBLISHED = '2026-11-03T19:32:47Z';
  const options = { ...OPTIONS, publishedAt: PUBLISHED };
  const known: IssueHit = { number: 7, labels: ['bug', 'qa:known'], state: 'open' };
  const fixed: IssueHit = { number: 9, labels: ['bug'], state: 'closed' };
  const FIXED_AT = '2026-11-05T10:00:00Z';
  const joinedByComment = (hit: IssueHit): QaIssue => ({
    ...issueOn(undefined, hit),
    comments: [`Seen again\n\n${metadata(group!.fingerprint)}`],
    ...(hit.state === 'closed' ? { completedAt: FIXED_AT } : {}),
  });
  const inBody = (hit: IssueHit): QaIssue => ({
    ...issueOn(group, hit),
    ...(hit.state === 'closed' ? { completedAt: FIXED_AT } : {}),
  });

  it('routes the finding to that issue', () => {
    const issues = [
      issueOn(undefined, { number: 3, labels: ['bug'], state: 'open' }),
      joinedByComment({ number: 9, labels: ['bug'], state: 'open' }),
    ];

    expect(hitsFor(issues, [group!.fingerprint])).toEqual([{ issue: issues[1], via: 'comment' }]);
    expect(openIssueOf(issues, [group!.fingerprint])).toEqual(new Map([[group!.fingerprint, 9]]));
    expect(toProposal(single(group), issues, options)).toMatchObject({
      kind: 'comment',
      existingIssue: 9,
    });
  });

  it.each<[string, IssueHit, Record<string, unknown>]>([
    ['a qa:known issue', known, { kind: 'comment', existingIssue: 7 }],
    [
      'an issue fixed after the tested version',
      fixed,
      { kind: 'comment', existingIssue: 9, reason: 'fixed-later' },
    ],
  ])('does not silence it on %s, and comments there instead', (_, hit, expected) => {
    expect(toProposal(single(group), [joinedByComment(hit)], options)).toMatchObject(expected);
  });

  it.each<[string, IssueHit, Record<string, unknown>]>([
    ['a qa:known issue', known, { kind: 'suppressed', existingIssue: 7, reason: 'known' }],
    [
      'an issue fixed after the tested version',
      fixed,
      { kind: 'suppressed', existingIssue: 9, reason: 'fixed-later' },
    ],
  ])('still silences it when the body of %s carries it', (_, hit, expected) => {
    const issue = { ...inBody(hit), comments: joinedByComment(hit).comments };

    expect(toProposal(single(group), [issue], options)).toMatchObject(expected);
  });
});
