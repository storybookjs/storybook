import { describe, expect, it } from 'vitest';

import { decide, readReplay } from './confirm.ts';
import type { Replay } from './schema.ts';

const good: Replay = { result: 'good' };
const bad = (symptom = 'No matching export for FlexBar'): Replay => ({ result: 'bad', symptom });
const untestable: Replay = { result: 'untestable', reason: 'the project has no docs' };

describe('readReplay', () => {
  it.each<[string, Replay]>([
    ['qa-confirm: good\n', good],
    ['building\r\nqa-confirm: bad HTTP 404\r\n', bad('HTTP 404')],
    ['qa-confirm: untestable the project has no docs', untestable],
    ['qa-confirm: bad first\nqa-confirm: good\nserver stopped', good],
  ])('reads the last result line of %j', (stdout, replay) => {
    expect(readReplay(stdout)).toEqual(replay);
  });

  it.each(['', 'Error: boom', 'qa-confirm: bad', 'qa-confirm: goodish', 'qa-confirm: maybe'])(
    'takes %j as untestable',
    (stdout) => {
      expect(readReplay(stdout).result).toBe('untestable');
    }
  );
});

describe('decide', () => {
  it.each<[string, Replay[], Replay[], string]>([
    ['fails only on the version under test', [bad(), bad()], [good, good], 'regression'],
    ['fails the same way on both', [bad(), bad()], [bad(), bad()], 'pre-existing'],
    [
      'fails on both with other versions and paths in the message',
      [bad('Cannot load /a/node_modules/x/index.js:3:1 (11.1.0)')],
      [bad('Cannot load /b/node_modules/x/index.js:9:2 (11.0.8)')],
      'pre-existing',
    ],
    ['fails differently on each', [bad('HTTP 404')], [bad('exited early')], 'undecided'],
    ['never fails', [good, good], [good, good], 'unconfirmed'],
    ['passes only on the version under test', [good], [bad()], 'unconfirmed'],
    ['fails in one run of two', [bad(), good], [good, good], 'unconfirmed'],
    ['fails in another way each run', [bad('one'), bad('two')], [good, good], 'unconfirmed'],
    ['is mixed on the stable version', [bad(), bad()], [bad(), good], 'undecided'],
    ['cannot be tested on the stable version', [bad(), bad()], [good, untestable], 'undecided'],
    ['cannot be tested on the version under test', [bad(), untestable], [good, good], 'undecided'],
    ['never ran on the stable version', [bad()], [], 'undecided'],
  ])('decides on a finding that %s', (_, candidate, control, verdict) => {
    expect(decide(candidate, control).verdict).toBe(verdict);
  });
});
