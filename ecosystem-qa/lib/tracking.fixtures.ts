import {
  type BatchInput,
  type BatchReport,
  costOf,
  type PlannedJob,
  renderBatchComment,
  type ReportedResult,
  spentUsd,
  type Written,
} from './tracking.ts';

export const HASH = '3f9c2a7b10de';

export const HARNESS = { __typename: 'Bot', login: 'github-actions' };

export const PERSON = { __typename: 'User', login: 'someone' };

export const job = (repo: string, part = 1): PlannedJob => ({
  repo,
  part,
  os: 'linux',
  engine: 'claude',
});

export const result = (
  repo: string,
  { part = 1, usd = 1.25 as number | null, startedAt = '2026-11-16T10:00:00Z' } = {}
): ReportedResult => ({
  request: { entry: { id: repo }, os: 'linux', engine: 'claude', plan: { part } },
  timing: { startedAt },
  usage: { usd },
  status: 'ok',
  checks: [{ state: 'pass' }, { state: 'fail' }],
});

export const input = (overrides: Partial<BatchInput> = {}): BatchInput => ({
  plan: { file: '11.0.md', hash: HASH },
  ref: 'qa/plans',
  batch: 1,
  batches: 2,
  version: '11.0.0-beta.3',
  runs: ['43900000001'],
  attempt: 1,
  groups: undefined,
  filing: 'dry',
  planned: [job('mealdrop'), job('mealdrop', 2), job('mantine')],
  results: [result('mealdrop'), result('mealdrop', { part: 2, usd: null })],
  findings: [{ kind: 'issue', title: '[SB 11 QA]: Dev server crashes' }],
  ...overrides,
});

let comments = 0;
export const comment = (
  body: string,
  author = HARNESS,
  editor: typeof HARNESS | null = null
): Written => ({
  id: `DC_${++comments}`,
  url: `https://github.com/storybookjs/storybook/discussions/1#discussioncomment-${comments}`,
  body,
  author,
  editor,
});

export const posted = (report: BatchReport, author = HARNESS) =>
  comment(
    renderBatchComment(report, {
      spend: spentUsd([], HASH, report),
      cost: costOf([], report),
      capUsd: 250,
      next: { start: 2 },
      expiresOn: '2027-02-14',
      carried: [],
      short: false,
    }),
    author
  );
