import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { describe, expect, it } from 'vitest';

import { groupByProject, renderConfirmations } from './confirm-sweep.ts';
import { readConfirmations, withConfirmations } from './confirm.ts';
import { asIssue, ENTRY, finding, loaded, single, VERSION } from './fixtures.ts';
import { byName, OPTIONS } from './proposals.fixtures.ts';
import { groupFindings, renderIssueBody, toProposal } from './proposals.ts';
import { Proposal, type Confirmation, type Finding, type Os, type Verdict } from './schema.ts';

const REPLAY = { script: 'replay-core.hmr.sh', env: [] };

const proposalOf = (overrides: Partial<Finding> = {}, os: Os = 'linux') => {
  const [group] = groupFindings([
    loaded(os, 'claude', [finding({ replay: REPLAY, ...overrides })]),
  ]);
  return asIssue(toProposal(single(group), [], OPTIONS));
};
const confirmed = (verdict: Verdict): Confirmation => ({
  verdict,
  reason: '',
  candidate: { version: VERSION },
  control: { version: '10.6.11' },
  replays: { candidate: [{ result: 'good' }], control: [{ result: 'good' }] },
});

describe('a proposal with a replay script', () => {
  it('names the script of its evidence and still parses', () => {
    const proposal = proposalOf();

    expect(proposal.replay).toEqual({
      entry: 'mealdrop',
      script: 'results/mealdrop/linux/claude/evidence/replay-core.hmr.sh',
      env: [],
    });
    expect(Proposal.parse(proposal)).toEqual(proposal);
    expect(renderIssueBody(proposal, byName)).toContain(
      'Replay script: [replay-core.hmr.sh](https://assets.example/replay-core.hmr.sh)'
    );
  });

  it('is not replayed when the finding comes from Windows', () => {
    expect(proposalOf({}, 'windows').replay).toBeUndefined();
  });
});

describe('groupByProject', () => {
  it('shares a project between findings with the same variables', () => {
    const same = [proposalOf(), proposalOf({ checkId: 'core.dev' })];
    const other = proposalOf({ checkId: 'core.build', replay: { ...REPLAY, env: ['A=1'] } });

    const { projects } = groupByProject([...same, other], [ENTRY]);

    expect(projects.map(({ findings }) => findings.length)).toEqual([2, 1]);
  });

  it('leaves out what is confirmed and names what has no script', () => {
    const { fingerprint } = proposalOf();
    const done = withConfirmations([proposalOf()], { [fingerprint]: confirmed('regression') });

    const { projects, left } = groupByProject(
      [...done, proposalOf({ replay: undefined })],
      [ENTRY]
    );

    expect(projects).toEqual([]);
    expect(left).toHaveLength(1);
  });
});

describe('withConfirmations', () => {
  it.each<[Verdict, string[]]>([
    ['regression', ['qa:regression']],
    ['pre-existing', ['qa:pre-existing']],
    ['unconfirmed', ['qa:unconfirmed']],
    ['undecided', []],
  ])('labels %s with %j and shows it in place of the baseline', (verdict, labels) => {
    const proposal = proposalOf();

    const [result] = withConfirmations([proposal], { [proposal.fingerprint]: confirmed(verdict) });

    const issue = asIssue(result!);
    expect(issue.labels).toEqual([...proposal.labels, ...labels]);
    expect(renderIssueBody(issue, byName)).not.toContain('**Baseline:**');
  });
});

describe('readConfirmations', () => {
  it('takes only those of the version and build under test', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'qa-confirmations-')), 'confirmations.json');
    const build = 'b'.repeat(40);
    const ofBuild = { ...confirmed('regression'), candidate: { version: VERSION, build } };
    writeFileSync(
      file,
      JSON.stringify({ ['a'.repeat(16)]: confirmed('regression'), ['b'.repeat(16)]: ofBuild })
    );

    expect(Object.keys(readConfirmations(file, { version: VERSION, build }))).toEqual([
      'b'.repeat(16),
    ]);
    expect(readConfirmations(`${file}.missing`, { version: VERSION })).toEqual({});
  });
});

describe('renderConfirmations', () => {
  it('puts regressions first', () => {
    const [old, broken] = [proposalOf(), proposalOf({ checkId: 'core.dev', title: 'Broken' })];

    const summary = renderConfirmations(
      [old, broken],
      {
        [old.fingerprint]: confirmed('pre-existing'),
        [broken.fingerprint]: confirmed('regression'),
      },
      []
    );

    expect(summary.indexOf('🚨 **regression**')).toBeLessThan(summary.indexOf('pre-existing'));
  });
});
