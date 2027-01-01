import { normalizeErrorSignature } from './fingerprint.ts';

// What one run of a replay script says about the finding.
export type Replay =
  | { result: 'good' }
  | { result: 'bad'; symptom: string }
  | { result: 'untestable'; reason: string };

export type Verdict = 'regression' | 'pre-existing' | 'unconfirmed' | 'undecided';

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
