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

// Decide what a finding is from its replay on the version under test and on the last stable one.
export const decide = (candidate: Replay, control: Replay): Decision => {
  switch (candidate.result) {
    case 'good':
      return { verdict: 'unconfirmed', reason: 'It did not fail on the version under test.' };
    case 'untestable':
      return {
        verdict: 'undecided',
        reason: `The version under test could not be tested: ${candidate.reason}.`,
      };
  }
  switch (control.result) {
    case 'good':
      return {
        verdict: 'regression',
        reason: 'It fails on the version under test and passes on the stable version.',
      };
    case 'untestable':
      return {
        verdict: 'undecided',
        reason: `The stable version could not be tested: ${control.reason}.`,
      };
    case 'bad':
      return normalizeErrorSignature(control.symptom) === normalizeErrorSignature(candidate.symptom)
        ? { verdict: 'pre-existing', reason: 'It fails the same way on the stable version.' }
        : {
            verdict: 'undecided',
            reason: `The stable version fails in another way: ${control.symptom}`,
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
    description: 'QA replayed it: it did not fail on the tested version',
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

export const symptomsOf = ({ replays: { candidate } }: Confirmation): string[] =>
  candidate.result === 'bad' ? [candidate.symptom] : [];

// Read the confirmations of one version or build. Those of another one say nothing about it.
export const readConfirmations = (file: string, { version, build }: Target): Confirmations =>
  existsSync(file)
    ? Object.fromEntries(
        Object.entries(Confirmations.parse(JSON.parse(readFileSync(file, 'utf8')))).filter(
          ([, { candidate }]) => candidate.version === version && candidate.build === build
        )
      )
    : {};
