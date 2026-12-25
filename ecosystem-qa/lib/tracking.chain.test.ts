import { describe, expect, it } from 'vitest';

import { USD_PER_RUN } from './plan-runs.ts';
import { comment, HARNESS, HASH, input, job, PERSON, posted, result } from './tracking.fixtures.ts';
import {
  batchCommentOf,
  batchDispatch,
  type BatchInput,
  batchReport,
  type BatchReport,
  nextStep,
  spentUsd,
  startNext,
  trackBatch,
  type Written,
} from './tracking.ts';

describe('nextStep', () => {
  const step = (
    overrides: Partial<BatchInput> = {},
    capUsd = 250,
    chain = true,
    reported?: Written
  ) => {
    const report = batchReport(input(overrides));
    return nextStep({
      report,
      spend: spentUsd([], HASH, report),
      capUsd,
      chain,
      reported,
      discussions: [],
    });
  };

  it('starts the batch after this one', () => {
    expect(step()).toEqual({ start: 2 });
  });

  it('stops at the cap and names the spent amount and the cap', () => {
    expect(step({}, 0.1)).toEqual({
      stop: 'Batch 2 was not started, because $6.43 is spent and the cap is $0.10.',
      resume: 2,
    });
  });

  it('stops after the last batch', () => {
    expect(step({ batch: 2 })).toEqual({ stop: 'Batch 2 is the last batch of the plan.' });
  });

  it('stops when the run does not chain', () => {
    expect(step({}, 250, false)).toEqual({
      stop: 'Batch 2 was not started, because this run does not chain.',
      resume: 2,
    });
  });

  it('repeats what the first report of a batch said comes next, and starts nothing again', () => {
    const first = posted(batchReport(input()));

    expect(step({}, 250, true, first)).toEqual({ stop: 'Batch 2 is started.' });
    expect(step({}, 0.1, false, first)).toEqual({ stop: 'Batch 2 is started.' });
  });

  it('stops when the batch left no result', () => {
    expect(step({ results: [] })).toEqual({
      stop: 'Batch 2 was not started, because batch 1 left no result.',
      resume: 2,
    });
  });

  it('stops when a comment of the plan was edited by someone else', () => {
    const report = batchReport(input({ batch: 2, batches: 3 }));
    const edited = comment(posted(batchReport(input())).body, HARNESS, PERSON);

    expect(
      nextStep({
        report,
        spend: spentUsd([edited], HASH, report),
        capUsd: 250,
        chain: true,
        reported: undefined,
        discussions: [],
      })
    ).toEqual({
      stop: `Batch 3 was not started, because the spend of this plan cannot be read from ${edited.url}, which someone other than the workflow edited.`,
      resume: 3,
    });
  });

  it('never names a batch at or below the current one', () => {
    for (const batch of [1, 2, 3, 4]) {
      const next = step({ batch, batches: 4 });
      expect('start' in next ? next.start : batch + 1).toBeGreaterThan(batch);
    }
  });
});

describe('trackBatch', () => {
  const batchOne = posted(
    batchReport(input({ planned: [job('mealdrop')], results: [result('mealdrop', { usd: 40 })] }))
  );
  const batchTwo = (usd: number, overrides: Partial<BatchInput> = {}) =>
    batchReport(
      input({
        batch: 2,
        batches: 3,
        runs: ['43900000002'],
        planned: [job('mantine')],
        results: [result('mantine', { usd })],
        ...overrides,
      })
    );
  const track = (
    report: BatchReport,
    comments: Written[],
    capUsd = 60,
    { chain = true, discussions = [] as string[] } = {}
  ) => {
    const tracked = trackBatch({
      report,
      comments,
      capUsd,
      chain,
      discussions,
      expiresOn: '2027-02-14',
    });
    if (!('body' in tracked)) {
      throw new Error(JSON.stringify(tracked));
    }
    return tracked;
  };

  it('stops the chain when the spend reaches the cap exactly, and starts it one cent below', () => {
    expect(track(batchTwo(20), [batchOne]).next).toEqual({
      stop: 'Batch 3 was not started, because $60.00 is spent and the cap is $60.00.',
      resume: 3,
    });
    expect(track(batchTwo(19.99), [batchOne]).next).toEqual({ start: 3 });
  });

  const costLines = (body: string) =>
    body.split('\n').filter((line) => /^(Batch \d+ cost|The plan cost) /.test(line));

  it('says what the batch cost and what the plan cost up to it', () => {
    const batchThree = batchReport(
      input({
        batch: 3,
        batches: 4,
        runs: ['43900000003'],
        planned: [job('primer-react')],
        results: [result('primer-react', { usd: 3 })],
      })
    );
    const second = comment(track(batchTwo(5), [batchOne], 250).body);

    expect(costLines(track(batchThree, [batchOne, second], 250).body)).toEqual([
      'Batch 3 cost $3.00 for 1 run.',
      'The plan cost $48.00 for 3 runs up to batch 3, of a cap of $250.00.',
    ]);
  });

  it('writes the same cost when the batch is reported again after later batches, also one whose cost may be short', () => {
    const later = (batch: number, attempt = 1) =>
      batchReport(
        input({
          batch,
          batches: 4,
          attempt,
          runs: [`4390000000${batch}`],
          planned: [job('primer-react')],
          results: [result('primer-react', { usd: batch })],
        })
      );
    const first = track(batchTwo(5), [batchOne], 250);
    const second = comment(first.body);
    const third = comment(track(later(3, 2), [batchOne, second], 250).body);
    const filed = track(batchTwo(5, { filing: 'filed' }), [batchOne, second, third], 250, {
      chain: false,
    });

    expect(costLines(third.body)).toContain(
      'The plan cost at least $48.00 for 3 runs up to batch 3, of a cap of $250.00.'
    );
    expect(filed.existing).toBe(second);
    expect(costLines(filed.body)).toEqual([
      'Batch 2 cost $5.00 for 1 run.',
      'The plan cost $45.00 for 2 runs up to batch 2, of a cap of $250.00.',
    ]);
    expect(costLines(filed.body)).toEqual(costLines(first.body));
  });

  it('sums every report of a batch that ran twice once, and counts a run collected again once', () => {
    const rerun = batchTwo(3, {
      version: '11.0.0-beta.4',
      runs: ['43900000012'],
      results: [result('mantine', { usd: 3, startedAt: '2026-11-17T09:00:00Z' })],
    });
    const both = batchTwo(3, {
      version: '11.0.0-beta.4',
      runs: ['43900000002', '43900000012'],
      results: [
        result('mantine', { usd: 5 }),
        result('mantine', { usd: 3, startedAt: '2026-11-17T09:00:00Z' }),
      ],
    });
    const second = comment(track(batchTwo(5), [batchOne], 250).body);
    const again = track(rerun, [batchOne, second], 250);

    expect(costLines(again.body)).toEqual([
      'Batch 2 cost $8.00 for 2 runs in 2 reports.',
      'The plan cost $48.00 for 3 runs up to batch 2, of a cap of $250.00.',
    ]);
    expect(costLines(track(both, [batchOne, second, comment(again.body)], 250).body)).toEqual([
      'Batch 2 cost $8.00 for 2 runs in 3 reports.',
      'The plan cost $48.00 for 3 runs up to batch 2, of a cap of $250.00.',
    ]);
  });

  it('stops at the cap on the cost of the whole plan, not on the cost of the batch', () => {
    const tracked = track(batchTwo(20), [batchOne]);

    expect(tracked.next).toEqual({
      stop: 'Batch 3 was not started, because $60.00 is spent and the cap is $60.00.',
      resume: 3,
    });
    expect(costLines(tracked.body)).toEqual([
      'Batch 2 cost $20.00 for 1 run.',
      'The plan cost $60.00 for 2 runs up to batch 2, of a cap of $60.00.',
    ]);
  });

  it('counts a run at the highest price any comment of the plan holds for it', () => {
    const report = (usd: number, runs: string[]) =>
      batchReport(
        input({ runs, planned: [job('mealdrop')], results: [result('mealdrop', { usd })] })
      );
    const high = posted(report(40, ['43900000001']));
    const low = posted(report(1, ['43900000001', '43900000009']));

    expect(track(batchTwo(19.99), [high, low]).next).toEqual({ start: 3 });
    expect(track(batchTwo(20), [high, low]).next).toMatchObject({ stop: expect.any(String) });
    expect(track(batchTwo(20), [low, high]).next).toMatchObject({ stop: expect.any(String) });
  });

  it('edits the comment of a batch that is reported again, and adds one for a new report', () => {
    const report = batchTwo(5);
    const first = track(report, [batchOne]);
    const reported = comment(first.body);

    expect(first.existing).toBeUndefined();
    expect(track(report, [batchOne, reported]).existing).toBe(reported);
  });

  it.each([
    ['adds a line above its hidden lines', (body: string) => `Reviewed, thanks.\n\n${body}`],
    ['removes its first hidden line', (body: string) => body.replace(/^.*\n/, '')],
    ['changes a hidden line', (body: string) => body.replace('usd=40.000000', 'usd=0.400000')],
  ])('stops the chain when a person %s of an earlier batch', (_, edit) => {
    const edited = comment(edit(batchOne.body), HARNESS, PERSON);
    const tracked = track(batchTwo(1), [edited], 250);

    expect(tracked.next).toEqual({
      stop: `Batch 3 was not started, because the spend of this plan cannot be read from ${edited.url}, which someone other than the workflow edited.`,
      resume: 3,
    });
    expect(tracked.body).toContain(
      'The plan cost at least $1.00 for 1 run up to batch 2, of a cap of $250.00.'
    );
  });

  it('writes nothing over a comment of the batch that someone else edited', () => {
    const report = batchTwo(5);
    const edited = comment(track(report, [batchOne]).body, HARNESS, PERSON);

    expect(
      trackBatch({
        report,
        comments: [batchOne, edited],
        capUsd: 250,
        chain: false,
        discussions: [],
        expiresOn: '2027-02-14',
      })
    ).toEqual({
      refuse: `Batch 2 is not reported again, because someone other than the workflow edited ${edited.url}, and writing over it would hide that edit. Every later batch of this plan stops at that comment.`,
    });
  });

  it.each([
    ['filed', 'dry'],
    ['filed', 'pending'],
    ['failed', 'dry'],
  ] as const)(
    'leaves a %s comment of the batch as it is when a %s report of the same runs comes again',
    (before, after) => {
      const reported = comment(track(batchTwo(5, { filing: before }), [batchOne]).body);

      expect(
        trackBatch({
          report: batchTwo(5, { filing: after }),
          comments: [batchOne, reported],
          capUsd: 250,
          chain: false,
          discussions: [],
          expiresOn: '2027-02-14',
        })
      ).toEqual({
        keep: `Batch 2 is not reported again, because ${reported.url} reports its filing, and this ${after} report would drop the issues it names. That comment stays as it is.`,
      });
    }
  );

  it.each([
    ['dry', 'dry'],
    ['pending', 'dry'],
    ['filed', 'filed'],
    ['failed', 'filed'],
  ] as const)(
    'edits a %s comment of the batch for a %s report of the same runs',
    (before, after) => {
      const reported = comment(track(batchTwo(5, { filing: before }), [batchOne]).body);

      expect(track(batchTwo(5, { filing: after }), [batchOne, reported]).existing).toBe(reported);
    }
  );

  it('starts the next batch only when the discussion holds a report of every batch before this one', () => {
    const batchThree = batchReport(input({ batch: 3, batches: 4, runs: ['43900000003'] }));
    const missing = (batch: number) => ({
      stop: `Batch 4 was not started, because this discussion holds no report of batch ${batch}, so the spend of the plan is unknown.`,
      resume: 4,
    });
    const second = comment(track(batchTwo(1), [batchOne]).body);

    expect(track(batchThree, [batchOne, second], 250).next).toEqual({ start: 4 });
    expect(track(batchThree, [second], 250).next).toEqual(missing(1));
    expect(track(batchThree, [batchOne], 250).next).toEqual(missing(2));
    expect(track(batchTwo(1), [], 250).next).toEqual({
      stop: 'Batch 3 was not started, because this discussion holds no report of batch 1, so the spend of the plan is unknown.',
      resume: 3,
    });
    expect(track(batchThree, [], 250).next).toEqual({
      stop: 'Batch 4 was not started, because this discussion holds no report of batches 1 and 2, so the spend of the plan is unknown.',
      resume: 4,
    });
    expect(track(batchThree, [second], 250).body).toContain('The plan cost at least $');
  });

  it('starts no batch that a report in the discussion went past already', () => {
    const second = comment(track(batchTwo(1), [batchOne]).body);
    const lateFirst = batchReport(input({ runs: ['43900000009'] }));

    expect(track(lateFirst, [batchOne, second], 250).next).toEqual({
      stop: 'Batch 2 was not started, because this discussion holds a report of batch 2 already, so another run of the plan went on from here.',
    });
  });

  it('keeps the reason the chain stopped when the batch is reported again, for example when it is filed', () => {
    const report = batchTwo(25);
    const capped = comment(track(report, [batchOne]).body);
    const filed = batchTwo(25, { filing: 'filed' });
    const again = trackBatch({
      report: filed,
      comments: [batchOne, capped],
      capUsd: 1000,
      chain: false,
      discussions: [],
      expiresOn: '2027-02-14',
    });

    expect(again).toMatchObject({
      existing: capped,
      next: {
        stop: 'Batch 3 was not started, because $65.00 is spent and the cap is $60.00.',
        resume: 3,
      },
    });
    expect('body' in again && again.body).toContain(
      'Next: Batch 3 was not started, because $65.00 is spent and the cap is $60.00.'
    );
  });

  it('starts no second chain from a second run of the same batch', () => {
    const first = comment(track(batchTwo(1), [batchOne]).body);
    const rerun = batchTwo(1, { runs: ['5'] });

    expect(track(rerun, [batchOne, first]).next).toEqual({
      stop: 'Batch 3 was not started again, because an earlier report of batch 2 started it already.',
    });
  });

  it('starts a batch again after the report that stopped it, when a second run of the batch chains', () => {
    const lost = comment(track(batchTwo(1, { results: [] }), [batchOne]).body);

    expect(track(batchTwo(1, { runs: ['6'] }), [batchOne, lost]).next).toEqual({ start: 3 });
  });

  it('prices a lost job once when a later attempt of the run reports it again, and its run on top once it finishes', () => {
    const planned = [job('mealdrop'), job('mantine')];
    const attempt = (number: number, results = [result('mealdrop', { usd: 1 })]) =>
      batchReport(input({ attempt: number, planned, results }));
    const reportOf = (report: BatchReport, comments: Written[]) => {
      const tracked = trackBatch({
        report,
        comments,
        capUsd: 250,
        chain: false,
        discussions: [],
        expiresOn: '2027-02-14',
      });
      if (!('body' in tracked)) {
        throw new Error(JSON.stringify(tracked));
      }
      return comment(tracked.body);
    };
    const first = reportOf(attempt(1), []);
    const second = reportOf(attempt(2), [first]);
    const third = reportOf(
      attempt(3, [
        result('mealdrop', { usd: 1 }),
        result('mantine', { usd: 4, startedAt: '2026-11-16T15:00:00Z' }),
      ]),
      [second]
    );
    const totalLine = ({ body }: Written) =>
      body.split('\n').find((line) => /sb-qa-total/.test(line));

    expect(totalLine(first)).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
    expect(totalLine(second)).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
    expect(spentUsd([third], HASH).usd).toBeCloseTo(1 + USD_PER_RUN + 4);
  });

  describe('a filed or failed comment and the reports that come after it', () => {
    const planned = [job('mealdrop'), job('mantine')];
    const mealdrop = result('mealdrop', { usd: 1 });
    const mantine = result('mantine', { usd: 2, startedAt: '2026-11-16T15:00:00Z' });
    const runOf100 = (
      filing: BatchInput['filing'],
      { attempt = 1, results = [mealdrop] }: Partial<BatchInput> = {}
    ) => batchReport(input({ runs: ['100'], batches: 3, attempt, filing, planned, results }));
    const discussion = () => {
      const comments: Written[] = [];
      return {
        comments,
        report: (report: BatchReport) => {
          const tracked = trackBatch({
            report,
            comments,
            capUsd: 250,
            chain: false,
            discussions: [],
            expiresOn: '2027-02-14',
          });
          if ('body' in tracked) {
            const at = tracked.existing ? comments.indexOf(tracked.existing) : comments.length;
            comments[at] = { ...(tracked.existing ?? comment('')), body: tracked.body };
          }
          return tracked;
        },
        total: () =>
          comments[0]!.body.split('\n').find((line) => line.startsWith('<!-- sb-qa-total')),
        filing: () =>
          comments[0]!.body.split('\n').find((line) => line.startsWith('<!-- sb-qa-filing')),
      };
    };

    it('records a run that a later attempt finished after the filing, and replaces the filed comment', () => {
      const thread = discussion();

      thread.report(runOf100('dry'));
      expect(thread.total()).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
      thread.report(runOf100('filed'));
      expect(thread.total()).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
      expect(thread.filing()).toBe('<!-- sb-qa-filing filed -->');
      const again = thread.report(runOf100('dry', { attempt: 2, results: [mealdrop, mantine] }));

      expect(again).toMatchObject({
        notice: `Batch 1 is reported again over ${thread.comments[0]!.url}, which reports its filing, because a run of this dry report has new numbers that the spend must count. The issues that comment named stay in its edit history.`,
      });
      expect(thread.total()).toBe('<!-- sb-qa-total usd=5.590000 runs=3 -->');
      expect(spentUsd(thread.comments, HASH).usd).toBeCloseTo(1 + USD_PER_RUN + 2);
    });

    it('counts that run toward the cap of the next batch', () => {
      const thread = discussion();
      thread.report(runOf100('dry'));
      thread.report(runOf100('filed'));
      thread.report(runOf100('dry', { attempt: 2, results: [mealdrop, mantine] }));
      const batchTwoOf = batchReport(
        input({
          batch: 2,
          batches: 3,
          runs: ['101'],
          planned: [job('primer-react')],
          results: [result('primer-react', { usd: 0.25 })],
        })
      );

      expect(
        nextStep({
          report: batchTwoOf,
          spend: spentUsd(thread.comments, HASH, batchTwoOf),
          capUsd: 5,
          chain: true,
          reported: undefined,
          discussions: [],
        })
      ).toEqual({
        stop: 'Batch 3 was not started, because $5.84 is spent and the cap is $5.00.',
        resume: 3,
      });
    });

    it('keeps the filed comment when the same dry report comes again with nothing new', () => {
      const thread = discussion();
      thread.report(runOf100('dry'));
      thread.report(runOf100('filed'));
      const filed = thread.comments[0]!.body;

      expect(thread.report(runOf100('dry'))).toEqual({
        keep: `Batch 1 is not reported again, because ${thread.comments[0]!.url} reports its filing, and this dry report would drop the issues it names. That comment stays as it is.`,
      });
      expect(thread.comments[0]!.body).toBe(filed);
      expect(thread.total()).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
    });

    it('ends filed with the spend unchanged when a new filing run reports pending after a failed filing', () => {
      const thread = discussion();
      thread.report(runOf100('dry'));
      thread.report(runOf100('failed'));
      expect(thread.filing()).toBe('<!-- sb-qa-filing failed -->');

      expect(thread.report(runOf100('pending'))).toMatchObject({ keep: expect.any(String) });
      expect(thread.filing()).toBe('<!-- sb-qa-filing failed -->');
      thread.report(runOf100('filed'));

      expect(thread.filing()).toBe('<!-- sb-qa-filing filed -->');
      expect(thread.total()).toBe('<!-- sb-qa-total usd=3.590000 runs=2 -->');
      expect(thread.comments).toHaveLength(1);
    });
  });

  it('reads the same runs collected in another order as the same report', () => {
    const forward = batchReport(input({ runs: ['43900000009', '43900000001'] }));
    const backward = batchReport(input({ runs: ['43900000001', '43900000009'] }));

    expect(forward.runs).toEqual(['43900000001', '43900000009']);
    expect(batchCommentOf([posted(forward)], backward)).toBeDefined();
    expect(spentUsd([posted(forward), posted(backward)], HASH).runs).toBe(3);
  });

  it('prints the dispatch that files a batch on its branch and with its engines, so the filing run plans the jobs that ran', () => {
    const report = batchReport(
      input({ ref: 'qa/try', planned: [{ ...job('mealdrop'), engine: 'codex' }], results: [] })
    );

    expect(track(report, []).body).toContain(
      '`gh workflow run ecosystem-qa.yml --ref qa/try -f plan=11.0.md -f batch=1 -f plan_hash=3f9c2a7b10de -f version=11.0.0-beta.3 -f engines=codex -f from_runs=43900000001 -f dry=false`'
    );
  });

  it('starts the next batch on the branch, engines and budget of this one', () => {
    const report = batchReport(
      input({
        ref: 'qa/try',
        budgetMinutes: '120',
        planned: [job('mealdrop'), { ...job('mealdrop'), engine: 'codex' }],
      })
    );

    expect(batchDispatch(report, 2)).toEqual([
      ...['workflow', 'run', 'ecosystem-qa.yml'],
      ...['--ref', 'qa/try', '-f', 'plan=11.0.md', '-f', 'batch=2', '-f', `plan_hash=${HASH}`],
      ...['-f', 'chain=true', '-f', 'version=11.0.0-beta.3', '-f', 'engines=claude,codex'],
      ...['-f', 'budget_minutes=120'],
    ]);
  });

  it('starts the next batch of a build on that build, whose version the sweep reads again', () => {
    const report = batchReport(input({ build: '3435e27065c0fd8e123c0251783882de4db00c1f' }));

    expect(batchDispatch(report, 2)).toEqual([
      ...['workflow', 'run', 'ecosystem-qa.yml'],
      ...['--ref', 'qa/plans', '-f', 'plan=11.0.md', '-f', 'batch=2', '-f', `plan_hash=${HASH}`],
      ...[
        '-f',
        'chain=true',
        '-f',
        'build=3435e27065c0fd8e123c0251783882de4db00c1f',
        '-f',
        'engines=claude',
      ],
    ]);
  });

  it('starts no batch from the first report of a later attempt of a run, whose earlier attempts may have spent', () => {
    const tracked = track(batchTwo(1, { attempt: 2 }), [batchOne], 250);
    const reported = comment(track(batchTwo(1), [batchOne], 250).body);

    expect(tracked.next).toEqual({
      stop: 'Batch 3 was not started, because attempt 2 of workflow run 43900000002 is its first report here, so what its earlier attempts spent, and whether one of them started batch 3, is unknown.',
      resume: 3,
    });
    expect(tracked.body).toContain('The plan cost at least $41.00 for 2 runs');
    expect(track(batchTwo(1, { attempt: 2 }), [batchOne, reported], 250).body).toContain(
      'The plan cost $41.00 for 2 runs'
    );
  });

  it('keeps saying "at least" when a batch whose spend may be short is reported again, for example when it is filed', () => {
    const stopped = comment(track(batchTwo(1, { attempt: 2 }), [batchOne], 250).body);
    const filed = track(batchTwo(1, { attempt: 2, filing: 'filed' }), [batchOne, stopped], 250, {
      chain: false,
    });

    expect(filed.existing).toBe(stopped);
    expect(filed.body).toContain(
      'Batch 2 cost $1.00 for 1 run.\nThe plan cost at least $41.00 for 2 runs up to batch 2, of a cap of $250.00.\n\nNext: Batch 3 was not started, because attempt 2 of workflow run 43900000002 is its first report here, so what its earlier attempts spent, and whether one of them started batch 3, is unknown.'
    );
  });

  it('stops the chain when a comment is gone that a later comment counted, also when its batch has another', () => {
    const again = batchReport(
      input({
        runs: ['43900000009'],
        planned: [job('mealdrop')],
        results: [result('mealdrop', { usd: 35, startedAt: '2026-11-17T09:00:00Z' })],
      })
    );
    const second = comment(track(again, [batchOne], 250, { chain: false }).body);
    const third = comment(track(batchTwo(1), [batchOne, second], 250).body);
    const batchThree = batchReport(
      input({ batch: 3, batches: 4, runs: ['43900000003'], planned: [job('primer-react')] })
    );
    const tracked = track(batchTwo(1), [second], 250);

    expect(track(batchTwo(1), [batchOne, second], 250).next).toEqual({ start: 3 });
    expect(tracked.next).toEqual({
      stop: 'Batch 3 was not started, because the comments of this discussion hold $35.00 for 1 run, where one of them was written with $75.00 for 2 runs, so a comment of the workflow is gone.',
      resume: 3,
    });
    expect(tracked.body).toContain('The plan cost at least $36.00 for 2 runs');
    expect(track(batchThree, [batchOne, second, third], 250).next).toEqual({ start: 4 });
    expect(track(batchThree, [batchOne, third], 250).next).toEqual({
      stop: 'Batch 4 was not started, because the comments of this discussion hold $41.00 for 2 runs, where one of them was written with $76.00 for 3 runs, so a comment of the workflow is gone.',
      resume: 4,
    });
  });

  it('keeps stopping the chain for a comment that is gone after the workflow writes again, by a filing or a start by hand', () => {
    const again = (filing: BatchInput['filing']) =>
      batchReport(
        input({
          runs: ['43900000009'],
          filing,
          planned: [job('mealdrop')],
          results: [result('mealdrop', { usd: 35, startedAt: '2026-11-17T09:00:00Z' })],
        })
      );
    const second = comment(track(again('dry'), [batchOne], 250, { chain: false }).body);
    const refiled = comment(track(again('filed'), [second], 250, { chain: false }).body);
    const stopped = track(batchTwo(1), [refiled], 250);
    const batchThree = batchReport(
      input({ batch: 3, batches: 4, runs: ['43900000003'], planned: [job('primer-react')] })
    );
    const byHand = track(batchThree, [refiled, comment(stopped.body)], 250);

    expect(stopped.next).toEqual({
      stop: 'Batch 3 was not started, because the comments of this discussion hold $35.00 for 1 run, where one of them was written with $75.00 for 2 runs, so a comment of the workflow is gone.',
      resume: 3,
    });
    expect(stopped.body).toContain('The plan cost at least $36.00 for 2 runs');
    expect(byHand.next).toEqual({
      stop: 'Batch 4 was not started, because the comments of this discussion hold $36.00 for 2 runs, where one of them was written with $76.00 for 3 runs, so a comment of the workflow is gone.',
      resume: 4,
    });
    expect(byHand.body).toContain('The plan cost at least $');
  });

  it('stops the chain and names the discussions when the plan has more than one', () => {
    const discussions = [
      'https://github.com/storybookjs/storybook/discussions/1',
      'https://github.com/storybookjs/storybook/discussions/3',
    ];
    const tracked = track(batchTwo(1), [batchOne], 250, { discussions });

    expect(tracked.next).toEqual({
      stop: `Batch 3 was not started, because the plan has 2 discussions, ${discussions[0]} and ${discussions[1]}, which share its spend.`,
      resume: 3,
    });
    expect(tracked.body).toContain('The plan cost at least $41.00');
    expect(track(batchTwo(1), [batchOne], 250, { discussions: [discussions[0]!] }).next).toEqual({
      start: 3,
    });
  });

  it('prints how to start the next batch by hand when the chain stops, and keeps it when the batch is reported again', () => {
    const lost = track(batchTwo(1, { results: [] }), [batchOne], 250);
    const line =
      'To start batch 3 by hand once the reason is gone, run `gh workflow run ecosystem-qa.yml --ref qa/plans -f plan=11.0.md -f batch=3 -f plan_hash=3f9c2a7b10de -f chain=true -f version=11.0.0-beta.3 -f engines=claude`.';
    const again = track(batchTwo(1, { attempt: 2 }), [batchOne, comment(lost.body)], 250);

    expect(lost.body).toContain(
      `Next: Batch 3 was not started, because batch 2 left no result.\n\n${line}`
    );
    expect(again.next).toEqual({
      stop: 'Batch 3 was not started, because batch 2 left no result.',
      resume: 3,
    });
    expect(again.body).toContain(line);
  });

  it('quotes a branch name that a shell reads as more than one word in the start by hand, in a span that its backtick cannot end', () => {
    const ref = 'qa/x;echo${IFS}hi;#`@o';
    const lost = track(batchTwo(1, { ref, results: [] }), [batchOne], 250);

    expect(lost.body).toContain(
      "To start batch 3 by hand once the reason is gone, run `` gh workflow run ecosystem-qa.yml --ref 'qa/x;echo${IFS}hi;#`@o' -f plan=11.0.md -f batch=3 -f plan_hash=3f9c2a7b10de -f chain=true -f version=11.0.0-beta.3 -f engines=claude ``."
    );
  });

  it('prints no start by hand for a batch that is started, that a report went past, or after the last batch', () => {
    const started = comment(track(batchTwo(1), [batchOne], 250).body);

    expect(started.body).not.toContain('by hand');
    expect(track(batchTwo(1, { runs: ['5'] }), [batchOne, started], 250).body).not.toContain(
      'by hand'
    );
    expect(track(batchTwo(1, { batches: 2 }), [batchOne], 250).body).not.toContain('by hand');
  });

  it('says that the next batch is started only once its dispatch went through', () => {
    const tracked = track(batchTwo(1), [batchOne], 250);
    const dispatched: number[] = [];
    const failed = startNext(tracked, () => {
      throw new Error('HTTP 403: Resource not accessible by integration');
    });

    expect(startNext(tracked, (batch) => dispatched.push(batch))).toEqual({ body: tracked.body });
    expect(dispatched).toEqual([3]);
    expect(tracked.body).toContain('Next: Batch 3 is started.');
    expect(failed.failure).toBe(
      'Batch 3 was not started, because its dispatch failed: HTTP 403: Resource not accessible by integration'
    );
    expect(failed.body).toContain(
      'Next: Batch 3 was not started, because its dispatch failed: HTTP 403: Resource not accessible by integration\n\nTo start batch 3 by hand'
    );
    expect(failed.body).not.toContain('is started');
  });

  it('dispatches nothing when the chain stops', () => {
    const tracked = track(batchTwo(1), [batchOne], 1);
    const dispatched: number[] = [];

    expect(startNext(tracked, (batch) => dispatched.push(batch))).toEqual({ body: tracked.body });
    expect(dispatched).toEqual([]);
  });
});
