import { describe, expect, it } from 'vitest';

import { asBatch, batchLocal, createBatcher } from './batch.ts';

const afterATurn = () => new Promise((resolve) => setImmediate(resolve));

// What a batch keeps: an object of its own, so that two calls in one batch get the same one.
const kept = batchLocal((_key: object) => ({}));
const key = {};

describe('asBatch', () => {
  it('keeps a value for everything in the batch, and one per key', async () => {
    const other = {};

    const values = await asBatch(async () => {
      const first = kept(key);
      await afterATurn();
      return [first, ...(await Promise.all([key, other].map(async (each) => kept(each))))];
    });

    expect(values[0]).toBeDefined();
    expect(values[1]).toBe(values[0]);
    expect(values[2]).not.toBe(values[0]);
  });

  it('keeps nothing outside a batch', () => {
    expect(kept(key)).toBeUndefined();
  });

  it('gives each batch its own, and a batch inside a batch that of the batch around it', async () => {
    const [outer, inner, next] = [
      ...(await asBatch(async () => [kept(key), await asBatch(() => kept(key))])),
      await asBatch(() => kept(key)),
    ];

    expect(inner).toBe(outer);
    expect(next).not.toBe(outer);
  });

  it('keeps nothing for what runs on after the batch, also when its work failed', async () => {
    const late: Promise<unknown>[] = [];
    const runOn = () => late.push(afterATurn().then(() => kept(key)));

    await asBatch(runOn);
    await expect(
      asBatch(() => {
        runOn();
        throw new Error('The story file cannot be read');
      })
    ).rejects.toThrow('The story file cannot be read');

    expect(await Promise.all(late)).toEqual([undefined, undefined]);
  });

  it('starts a batch of its own inside what runs on after a batch', async () => {
    let late: Promise<unknown> | undefined;
    const inBatch = await asBatch(() => {
      late = afterATurn().then(() => asBatch(() => kept(key)));
      return kept(key);
    });

    expect(await late).toBeDefined();
    expect(await late).not.toBe(inBatch);
  });
});

describe('createBatcher', () => {
  it('runs the calls that arrive together as one batch, and later calls as the next', async () => {
    const batches: string[][] = [];
    const greet = createBatcher((names: string[]) => {
      batches.push(names);
      return names.map(async (name) => `Hello ${name}`);
    });

    const greetings = await Promise.all(['Ada', 'Bob'].map(greet));
    await greet('Cyd');

    expect(greetings).toEqual(['Hello Ada', 'Hello Bob']);
    expect(batches).toEqual([['Ada', 'Bob'], ['Cyd']]);
  });

  it('runs each batch as a batch of its own, also when the calls come from inside another', async () => {
    const keptFor = createBatcher(async (names: string[]) => {
      await afterATurn();
      return names.map(async () => kept(key));
    });

    const [ada, bob] = await Promise.all(['Ada', 'Bob'].map(keptFor));
    const [around, cyd] = await asBatch(async () => [kept(key), await keptFor('Cyd')]);

    expect(ada).toBeDefined();
    expect(bob).toBe(ada);
    expect(cyd).not.toBe(ada);
    expect(cyd).not.toBe(around);
  });

  it('settles each call with its own result, while the batch lasts until the last', async () => {
    let finishSlow = () => {};
    const keptAfter: unknown[] = [];
    const wait = createBatcher((names: string[]) =>
      names.map(async (name) => {
        if (name === 'slow') {
          await new Promise<void>((resolve) => (finishSlow = resolve));
          keptAfter.push(kept(key));
        }
        return name;
      })
    );

    const slow = wait('slow');
    await expect(wait('fast')).resolves.toBe('fast');

    finishSlow();
    await expect(slow).resolves.toBe('slow');
    expect(keptAfter[0]).toBeDefined();
  });

  it('does not hold up a call while an earlier batch runs', async () => {
    let finishFirst = () => {};
    const wait = createBatcher((names: string[]) =>
      names.map(async (name) => {
        if (name === 'first') {
          await new Promise<void>((resolve) => (finishFirst = resolve));
        }
        return name;
      })
    );

    const first = wait('first');
    await afterATurn();
    await expect(wait('second')).resolves.toBe('second');

    finishFirst();
    await expect(first).resolves.toBe('first');
  });

  it('runs one batch at a time when asked, with every call that arrived meanwhile in the next', async () => {
    const batches: string[][] = [];
    let finishFirst = () => {};
    const wait = createBatcher(
      (names: string[]) => {
        batches.push(names);
        return names.map(async (name) => {
          if (name === 'first') {
            await new Promise<void>((resolve) => (finishFirst = resolve));
          }
          return name;
        });
      },
      { oneAtATime: true }
    );

    const first = wait('first');
    await afterATurn();
    const second = wait('second');
    await afterATurn();
    const third = wait('third');
    await afterATurn();
    expect(batches).toEqual([['first']]);

    finishFirst();
    await Promise.all([first, second, third]);
    expect(batches).toEqual([['first'], ['second', 'third']]);
  });

  it('fails only the call whose result fails', async () => {
    const check = createBatcher((names: string[]) =>
      names.map(async (name) => {
        if (name === 'bad') {
          throw new Error('Bad input');
        }
        return name;
      })
    );

    expect(await Promise.allSettled(['good', 'bad'].map(check))).toMatchObject([
      { status: 'fulfilled', value: 'good' },
      { status: 'rejected', reason: new Error('Bad input') },
    ]);
  });

  it.each([
    [
      'throws',
      (): Promise<string>[] => {
        throw new Error('The batch failed');
      },
    ],
    [
      'fails',
      async (): Promise<Promise<string>[]> => {
        throw new Error('The batch failed');
      },
    ],
    ['gives too few results', (): Promise<string>[] => [Promise.resolve('one')]],
  ])('fails every call of a batch that %s, and runs the next batch', async (_, runBatch) => {
    let failing = true;
    const check = createBatcher((names: string[]) =>
      failing ? runBatch() : names.map(async (name) => name)
    );

    const results = await Promise.allSettled(['one', 'two'].map(check));
    failing = false;

    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    await expect(check('three')).resolves.toBe('three');
  });
});
