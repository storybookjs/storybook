import { existsSync, readFileSync } from 'node:fs';

import { normalizeErrorSignature } from './fingerprint.ts';
import {
  Confirmations,
  type Confirmation,
  type Proposal,
  type Replay,
  type Verdict,
} from './schema.ts';
import type { Target } from './target.ts';

export interface Decision {
  verdict: Verdict;
  reason: string;
}

const RESULT_LINE = /^qa-confirm: (?:(good)|(bad|untestable) (\S.*))$/;

// Read the last result line a replay script printed.
//
// The exit status decides nothing: `grep` and `test` also exit 1, so a script that broke would pass
// for a finding that failed.
export const readReplay = (stdout: string): Replay => {
  const line = stdout
    .split(/\r?\n/)
    .map((text) => text.trim())
    .findLast((text) => text.startsWith('qa-confirm:'));
  const [, good, other, text] = RESULT_LINE.exec(line ?? '') ?? [];
  if (good) {
    return { result: 'good' };
  }
  if (other === 'bad') {
    return { result: 'bad', symptom: text! };
  }
  return {
    result: 'untestable',
    reason:
      text ??
      (line ? `the script printed "${line}"` : 'the script ended without a qa-confirm line'),
  };
};

type ArmState =
  | { state: 'passes' }
  | { state: 'fails'; symptom: string }
  | { state: 'mixed' }
  | { state: 'untestable'; reason: string };

const stateOf = (replays: readonly Replay[]): ArmState => {
  const untestable = replays.find((replay) => replay.result === 'untestable');
  if (untestable) {
    return { state: 'untestable', reason: untestable.reason };
  }
  const symptoms = replays.flatMap((replay) => (replay.result === 'bad' ? [replay.symptom] : []));
  const [symptom] = symptoms;
  if (symptom === undefined) {
    return replays.length > 0
      ? { state: 'passes' }
      : { state: 'untestable', reason: 'the script never ran' };
  }
  const oneSymptom = new Set(symptoms.map(normalizeErrorSignature)).size === 1;
  return symptoms.length === replays.length && oneSymptom
    ? { state: 'fails', symptom }
    : { state: 'mixed' };
};

// Decide what a finding is from its replays on the version under test and on the last stable one.
export const decide = (candidate: readonly Replay[], control: readonly Replay[]): Decision => {
  const tested = stateOf(candidate);
  const stable = stateOf(control);
  switch (tested.state) {
    case 'passes':
      return { verdict: 'unconfirmed', reason: 'It never failed on the version under test.' };
    case 'mixed':
      return {
        verdict: 'unconfirmed',
        reason: 'It did not fail the same way in every run on the version under test.',
      };
    case 'untestable':
      return {
        verdict: 'undecided',
        reason: `The version under test could not be tested: ${tested.reason}.`,
      };
  }
  switch (stable.state) {
    case 'passes':
      return {
        verdict: 'regression',
        reason: 'It fails on the version under test and passes on the stable version.',
      };
    case 'mixed':
      return {
        verdict: 'undecided',
        reason: 'It fails on the version under test and gives mixed results on the stable version.',
      };
    case 'untestable':
      return {
        verdict: 'undecided',
        reason: `The stable version could not be tested: ${stable.reason}.`,
      };
    case 'fails':
      return normalizeErrorSignature(stable.symptom) === normalizeErrorSignature(tested.symptom)
        ? { verdict: 'pre-existing', reason: 'It fails the same way on the stable version.' }
        : {
            verdict: 'undecided',
            reason: `The stable version fails in another way: ${stable.symptom}`,
          };
  }
};

export const VERDICT_LABELS: Partial<Record<Verdict, { name: string; description: string }>> = {
  regression: {
    name: 'qa:regression',
    description: 'QA replayed it: fails on the tested version, passes on the stable one before it',
  },
  'pre-existing': {
    name: 'qa:pre-existing',
    description: 'QA replayed it: the stable version before the tested one fails the same way',
  },
  unconfirmed: {
    name: 'qa:unconfirmed',
    description: 'QA replayed it: it did not fail every time on the tested version',
  },
};

const withConfirmation = (proposal: Proposal, confirmation: Confirmation | undefined): Proposal => {
  if (proposal.kind !== 'issue' || proposal.confirmation || !confirmation) {
    return proposal;
  }
  const label = VERDICT_LABELS[confirmation.verdict]?.name;
  return { ...proposal, confirmation, labels: [...proposal.labels, ...(label ? [label] : [])] };
};

// Give each issue proposal the confirmation of its fingerprint, and the label of its verdict.
export const withConfirmations = (
  proposals: Proposal[],
  confirmations: Confirmations
): Proposal[] =>
  proposals.map((proposal) => withConfirmation(proposal, confirmations[proposal.fingerprint]));

export const symptomsOf = ({ replays }: Confirmation): string[] =>
  replays.candidate
    .flatMap((replay) => (replay.result === 'bad' ? [replay.symptom] : []))
    .slice(0, 1);

// Read the confirmations of one version or build. Those of another one say nothing about it.
export const readConfirmations = (file: string, { version, build }: Target): Confirmations =>
  existsSync(file)
    ? Object.fromEntries(
        Object.entries(Confirmations.parse(JSON.parse(readFileSync(file, 'utf8')))).filter(
          ([, { candidate }]) => candidate.version === version && candidate.build === build
        )
      )
    : {};
