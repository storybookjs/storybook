import { readdirSync, statSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { vol } from 'memfs';

import { createDocgenCache } from './docgen-cache.ts';
import type { DocgenProvider, DocgenProviderInput, DocgenResult } from './types.ts';

vi.mock('node:fs', { spy: true });

const BUTTON = '/repo/Button.tsx';
const TYPES = '/repo/types.ts';

const inputFor = (title: string, overrides: Partial<DocgenProviderInput> = {}) =>
  ({
    entry: {
      type: 'story',
      subtype: 'story',
      id: `${title.toLowerCase()}--primary`,
      name: 'Primary',
      title,
      importPath: `./${title}.stories.tsx`,
    },
    ...overrides,
  }) as DocgenProviderInput;

const resultFor = (
  { entry }: DocgenProviderInput,
  files: string[] | undefined = [BUTTON, TYPES],
  payload: object = {}
): DocgenResult => ({
  status: 'fulfilled',
  value: { id: entry.title, name: entry.title, path: entry.importPath, jsDocTags: {}, ...payload },
  dependencies: files && { files },
});

const edit = (file: string, text: string) => {
  vol.writeFileSync(file, text);
  vi.advanceTimersByTime(5000);
};

const setup = (extract = (input: DocgenProviderInput) => resultFor(input)) => {
  const extracted = vi.fn<DocgenProvider>(async (inputs) => inputs.map(extract));
  return { provider: createDocgenCache(extracted), extracted };
};

beforeEach(() => {
  vi.useFakeTimers();
  vol.reset();
  vol.fromJSON({ [BUTTON]: 'button', [TYPES]: 'types' });
  vi.mocked(statSync).mockImplementation(vol.statSync.bind(vol) as typeof statSync);
  vi.mocked(readdirSync).mockImplementation(vol.readdirSync.bind(vol) as typeof readdirSync);
  vi.advanceTimersByTime(5000);
  return () => vi.useRealTimers();
});

describe('createDocgenCache', () => {
  it('reuses a payload while its files stay the same', async () => {
    const { provider, extracted } = setup();
    const first = await provider([inputFor('Button')]);

    expect(await provider([inputFor('Button')])).toEqual(first);
    expect(extracted).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['is edited', () => edit(TYPES, 'type')],
    ['is deleted', () => vol.unlinkSync(TYPES)],
    [
      'is replaced by one with the same size and modification time',
      () => {
        const { atime, mtime } = vol.statSync(TYPES);
        edit(TYPES, 'typez');
        vol.utimesSync(TYPES, atime, mtime);
      },
    ],
  ])('extracts again when a file %s', async (_, change) => {
    const { provider, extracted } = setup();
    await provider([inputFor('Button')]);
    change();
    await provider([inputFor('Button')]);

    expect(extracted).toHaveBeenCalledTimes(2);
  });

  it('asks the provider only for the components it does not have, and keeps the order', async () => {
    const { provider, extracted } = setup();
    await provider([inputFor('Card')]);

    const results = await provider(['Button', 'Card', 'Icon'].map((title) => inputFor(title)));

    expect(extracted).toHaveBeenLastCalledWith([inputFor('Button'), inputFor('Icon')]);
    expect(results.map((result) => result.status === 'fulfilled' && result.value?.name)).toEqual([
      'Button',
      'Card',
      'Icon',
    ]);
  });

  it('extracts again when the index entry changes', async () => {
    const { provider, extracted } = setup();
    const input = inputFor('Button');
    await provider([input]);
    await provider([{ entry: { ...input.entry, importPath: './src/Button.stories.tsx' } }]);

    expect(extracted).toHaveBeenCalledTimes(2);
  });

  it.each<[string, (input: DocgenProviderInput) => DocgenResult]>([
    ['without dependencies', (input) => ({ ...resultFor(input), dependencies: undefined })],
    ['with a dependency that is not on disk', (input) => resultFor(input, [BUTTON, '/repo/size'])],
    ['that is rejected', () => ({ status: 'rejected', reason: new Error('failed') })],
    ['with an error', (input) => resultFor(input, [BUTTON], { error: { name: 'E', message: '' } })],
    [
      'with a subcomponent that has an error',
      (input) =>
        resultFor(input, [BUTTON], {
          subcomponents: { Item: { name: 'Item', error: { name: 'E', message: '' } } },
        }),
    ],
  ])('does not keep a result %s', async (_, extract) => {
    const { provider, extracted } = setup(extract);
    await provider([inputFor('Button')]);
    await provider([inputFor('Button')]);

    expect(extracted).toHaveBeenCalledTimes(2);
  });

  it('does not keep a result when one of its files changed while it was extracted', async () => {
    const { provider, extracted } = setup();
    extracted.mockImplementationOnce(async ([input]) => {
      vol.writeFileSync(TYPES, 'newer types');
      return [resultFor(input)];
    });
    await provider([inputFor('Button')]);
    vi.advanceTimersByTime(5000);
    await provider([inputFor('Button')]);

    expect(extracted).toHaveBeenCalledTimes(2);
  });

  it('compares a folder by the files in it', async () => {
    const { provider, extracted } = setup((input) => resultFor(input, ['/repo']));
    await provider([inputFor('Button')]);

    vol.writeFileSync('/repo/types.ts.tmp', 'types, saved by replacing the file');
    vol.renameSync('/repo/types.ts.tmp', TYPES);
    vi.advanceTimersByTime(5000);
    await provider([inputFor('Button')]);
    expect(extracted).toHaveBeenCalledTimes(1);

    edit('/repo/globals.d.ts', 'declare const VERSION: string;');
    await provider([inputFor('Button')]);
    expect(extracted).toHaveBeenCalledTimes(2);
  });

  it('leaves basic requests to the provider', async () => {
    const { provider, extracted } = setup();
    await provider([inputFor('Button')]);
    await provider([inputFor('Button', { detail: 'basic' })]);
    await provider([inputFor('Button')]);

    expect(extracted.mock.calls.map(([[input]]) => input.detail)).toEqual([undefined, 'basic']);
  });
});
