import type { Decision, Replay } from './confirm.ts';
import type { Investigation } from './investigate.ts';
import type { Target } from './target.ts';

export interface Confirmation extends Decision {
  title: string;
  repo: string;
  commit: string;
  candidate: Target;
  control: Target;
  replays: { candidate: Replay[]; control: Replay[] };
  investigation?: Investigation;
}

const replayText = (replay: Replay): string => {
  switch (replay.result) {
    case 'good':
      return 'good';
    case 'bad':
      return `bad: ${replay.symptom}`;
    case 'untestable':
      return `untestable: ${replay.reason}`;
  }
};

const nameOf = ({ version, build }: Target): string =>
  build ? `${version}, build ${build.slice(0, 10)}` : version;

const listOr = (lines: string[], none: string): string[] => (lines.length > 0 ? lines : [none]);

const item = ({ number, title }: { number: number; title: string }) =>
  `- https://github.com/storybookjs/storybook/issues/${number} ${title}`;

const investigationLines = (found: Investigation): string[] => [
  '',
  '## Where to look',
  '',
  'These are leads, picked by the words they share with the finding. None is a proven cause.',
  '',
  `### PRs only in the version under test (${found.mergedPrs} in all)`,
  '',
  ...listOr(
    found.suspects.map((pr) => `${item(pr)} (shares: ${pr.matches.join(', ')})`),
    'None shares a word with the finding.'
  ),
  ...(found.buildPrs.length > 0
    ? ['', '### The PR that the build was made from', '', ...found.buildPrs.map(item)]
    : []),
  '',
  '### Related issues',
  '',
  ...listOr(
    found.issues.map((issue) => `${item(issue)} (${issue.state})`),
    'The search found none.'
  ),
  ...found.problems.map((problem) => `\nNot complete. ${problem}`),
];

export const reportOf = (confirmation: Confirmation): string => {
  const { verdict, reason, title, repo, commit, candidate, control, replays } = confirmation;
  const prerelease = candidate.build !== undefined || candidate.version.includes('-');
  return [
    verdict === 'regression' ? `# 🚨 REGRESSION: ${title}` : `# ${verdict}: ${title}`,
    '',
    reason,
    ...(verdict === 'regression' && prerelease
      ? [
          '',
          'The version under test is a build or a prerelease and the stable one is a release, so check that the failure does not come from how it installs.',
        ]
      : []),
    '',
    `Project: ${repo} at ${commit}`,
    '',
    '| Version | Role | Replays |',
    '| --- | --- | --- |',
    ...(
      [
        [candidate, 'under test', replays.candidate],
        [control, 'stable', replays.control],
      ] as const
    ).map(
      ([target, role, runs]) =>
        `| ${nameOf(target)} | ${role} | ${runs.map((run) => replayText(run).replaceAll('|', '\\|')).join('<br>')} |`
    ),
    ...(confirmation.investigation ? investigationLines(confirmation.investigation) : []),
    '',
  ].join('\n');
};
