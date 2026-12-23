import { fence, inlineTitle } from './markdown.ts';
import { redactSecrets } from './redact.ts';
import type { Confirmation, Investigation, Replay, Verdict } from './schema.ts';
import type { Target } from './target.ts';

const MAX_REPLAY_TEXT = 300;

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

const cap = (text: string) => redactSecrets(text).slice(0, MAX_REPLAY_TEXT);

const nameOf = ({ version, build }: Target): string =>
  build ? `${version}, build ${build.slice(0, 10)}` : version;

const VERDICT_LINE: Record<Verdict, (candidate: string, control: string) => string> = {
  regression: (candidate, control) =>
    `🚨 **Regression.** It fails on ${candidate} and passes on ${control}, the stable version before it.`,
  'pre-existing': (candidate, control) =>
    `**Not a regression.** It fails on ${candidate} and in the same way on ${control}, the stable version before it.`,
  unconfirmed: (candidate, control) =>
    `**Unconfirmed.** It did not fail in the same way every time on ${candidate}. The stable version before it is ${control}.`,
  undecided: (candidate, control) =>
    `**Undecided.** The replays on ${candidate} and on ${control}, the stable version before it, do not say whether this is a regression.`,
};

// GitHub does not note a link to this host on the PR or issue it leads to, and most leads are wrong.
const item = ({ number, title }: { number: number; title: string }) =>
  `- [#${number}](https://redirect.github.com/storybookjs/storybook/issues/${number}) ${inlineTitle(title)}`;

const orNone = (lines: string[], none: string): string[] => (lines.length > 0 ? lines : [none]);

const investigationLines = (found: Investigation): string[] => [
  '',
  '<details>',
  '<summary>Where to look: PRs and issues that share words with this finding</summary>',
  '',
  'None of these is a proven cause.',
  '',
  `PRs only in the version under test (${found.mergedPrs} in all):`,
  '',
  ...orNone(
    found.suspects.map((pr) => `${item(pr)}, shares ${inlineTitle(pr.matches.join(', '))}`),
    'None shares a word with the finding.'
  ),
  ...(found.buildPrs.length > 0
    ? ['', 'The PR that the build was made from:', '', ...found.buildPrs.map(item)]
    : []),
  '',
  'Related issues:',
  '',
  ...orNone(
    found.issues.map((issue) => `${item(issue)} (${issue.state})`),
    'The search found none.'
  ),
  ...found.problems.flatMap((problem) => ['', 'Not complete:', '', fence(problem, 'text')]),
  '',
  '</details>',
];

// Render a confirmation for an issue body. What the scripts printed is untrusted, so it stays in a
// fence.
export const confirmationLines = (confirmation: Confirmation): string[] => {
  const { verdict, reason, candidate, control, replays, investigation } = confirmation;
  const prerelease = candidate.build !== undefined || candidate.version.includes('-');
  return [
    VERDICT_LINE[verdict](nameOf(candidate), nameOf(control)),
    ...(verdict === 'regression' && prerelease
      ? [
          '',
          'The version under test is a build or a prerelease and the stable one is a release, so check that the failure does not come from how it installs.',
        ]
      : []),
    '',
    fence(
      [
        ...(verdict === 'undecided' ? [cap(reason), ''] : []),
        ...(
          [
            [candidate, replays.candidate],
            [control, replays.control],
          ] as const
        ).flatMap(([target, runs]) => [
          `${nameOf(target)}:`,
          ...runs.map((run) => `  ${cap(replayText(run))}`),
        ]),
      ].join('\n'),
      'text'
    ),
    ...(investigation ? investigationLines(investigation) : []),
  ];
};
