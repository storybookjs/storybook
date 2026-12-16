import { describe, expect, it } from 'vitest';

import { asBatch, createBatcher } from './batch.ts';
import { type ExportReader, exportIndexOf } from './follow-export.ts';
import { createModuleResolver } from './module-resolver.ts';

const fulfilled = <T>(value: T) => ({ status: 'fulfilled' as const, value });
const afterATurn = () => new Promise((resolve) => setImmediate(resolve));

describe('createBatcher', () => {
  it('runs the calls that arrive together as one batch, and later calls as the next', async () => {
    const batches: string[][] = [];
    const greet = createBatcher(async (names: string[]) => {
      batches.push(names);
      return names.map((name) => fulfilled(`Hello ${name}`));
    });

    const greetings = await Promise.all(['Ada', 'Bob'].map(greet));
    await greet('Cyd');

    expect(greetings).toEqual(['Hello Ada', 'Hello Bob']);
    expect(batches).toEqual([['Ada', 'Bob'], ['Cyd']]);
  });

  it('runs each batch as one batch of reads', async () => {
    const reader: ExportReader = { resolver: createModuleResolver() };
    const indexOf = createBatcher(async (names: string[]) => {
      await afterATurn();
      return names.map(() => fulfilled(exportIndexOf(reader)));
    });

    const [ada, bob] = await Promise.all(['Ada', 'Bob'].map(indexOf));
    const cyd = await indexOf('Cyd');

    expect(bob).toBe(ada);
    expect(cyd).not.toBe(ada);
  });

  it('runs a batch as its own batch of reads when the calls come from inside another', async () => {
    const reader: ExportReader = { resolver: createModuleResolver() };
    const indexOf = createBatcher(async (names: string[]) =>
      names.map(() => fulfilled(exportIndexOf(reader)))
    );

    const [enclosing, batched] = await asBatch(async () => [
      exportIndexOf(reader),
      await indexOf('Ada'),
    ]);

    expect(batched).not.toBe(enclosing);
  });

  it('does not hold up a call while an earlier batch runs', async () => {
    let finishFirst = () => {};
    const wait = createBatcher(async (names: string[]) => {
      if (names.includes('first')) {
        await new Promise<void>((resolve) => (finishFirst = resolve));
      }
      return names.map(fulfilled);
    });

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
      async (names: string[]) => {
        batches.push(names);
        if (names.includes('first')) {
          await new Promise<void>((resolve) => (finishFirst = resolve));
        }
        return names.map(fulfilled);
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

  it('fails only the call whose result is rejected, and every call of a batch that throws', async () => {
    const check = createBatcher(async (names: string[]) => {
      if (names.includes('throw')) {
        throw new Error('The batch failed');
      }
      return names.map((name) =>
        name === 'bad'
          ? { status: 'rejected' as const, reason: new Error('Bad input') }
          : fulfilled(name)
      );
    });

    expect(await Promise.allSettled(['good', 'bad'].map(check))).toMatchObject([
      { status: 'fulfilled', value: 'good' },
      { status: 'rejected', reason: new Error('Bad input') },
    ]);
    expect(await Promise.allSettled(['good', 'throw'].map(check))).toMatchObject([
      { status: 'rejected', reason: new Error('The batch failed') },
      { status: 'rejected', reason: new Error('The batch failed') },
    ]);
  });
});
