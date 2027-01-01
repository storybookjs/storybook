import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dirname, join } from 'pathe';

import { findFiles, runCodemod } from './codemod.ts';

vi.mock('storybook/internal/node-logger', { spy: true });

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'storybook-run-codemod-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const addFiles = (...files: string[]) => {
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), 'export default {};');
  }
};

it('reads a list of files as paths, not as globs', async () => {
  addFiles('(app)/[id]/main.ts');
  const file = join(root, '(app)/[id]/main.ts');

  const { errorCount } = await runCodemod([file], (info) => `${info.source}\n// migrated`, {
    skipFormatting: true,
  });

  expect(errorCount).toBe(0);
  expect(readFileSync(file, 'utf-8')).toBe('export default {};\n// migrated');
});

describe('findFiles', () => {
  beforeEach(() => {
    vi.spyOn(process, 'cwd').mockReturnValue(join(root, 'packages/a'));
  });

  afterEach(() => {
    vi.mocked(process.cwd).mockRestore();
  });

  const find = async (pattern: string) =>
    (await findFiles(pattern)).map((file) => file.slice(root.length + 1)).sort();

  it('skips what is inside a directory named like a story file', async () => {
    addFiles(
      'packages/a/Button.stories.tsx',
      'packages/a/__screenshots__/Button.stories.tsx/Primary.png'
    );

    expect(await find('**/*.stories.tsx')).toEqual(['packages/a/Button.stories.tsx']);
  });

  it.each([
    ['src/(group)', 'src/(group)'],
    ['./src/(group)/', 'src/(group)'],
    ['../a/src/(group)', 'src/(group)'],
    ['(group)', '(group)'],
    ['[locale]', '[locale]'],
    ['{name}', '{name}'],
  ])('reads the directory %s as all files in it', async (pattern, directory) => {
    addFiles(`packages/a/${directory}/nested/Button.stories.tsx`, 'packages/a/group/B.ts');

    expect(await find(pattern)).toEqual([`packages/a/${directory}/nested/Button.stories.tsx`]);
  });

  it.each(['app/(marketing)/**/*.stories.tsx', '*/(marketing)/**/*.stories.tsx'])(
    'reads the route group in %s as a directory name',
    async (pattern) => {
      addFiles(
        'packages/a/app/(marketing)/Hero.stories.tsx',
        'packages/a/app/marketing/Hero.stories.tsx'
      );

      expect(await find(pattern)).toEqual(['packages/a/app/(marketing)/Hero.stories.tsx']);
    }
  );

  it.each(['Button(1).stories.tsx', '!Intro.stories.tsx', '[id].stories.tsx'])(
    'reads the file src/%s as a path',
    async (file) => {
      addFiles(`packages/a/src/${file}`, 'packages/a/src/Button1.stories.tsx');

      expect(await find(`src/${file}`)).toEqual([`packages/a/src/${file}`]);
    }
  );

  it('finds a dot directory at the top level and below it', async () => {
    addFiles('packages/a/.storybook/A.stories.tsx', 'packages/a/ui/.storybook/B.stories.tsx');

    expect(await find('**/.storybook/**/*.stories.tsx')).toEqual([
      'packages/a/.storybook/A.stories.tsx',
      'packages/a/ui/.storybook/B.stories.tsx',
    ]);
  });

  it.each(['(src|lib)/**/*.stories.tsx', '@(src|lib)/**/*.stories.tsx'])(
    'finds the files of both choices of %s',
    async (pattern) => {
      addFiles('packages/a/src/A.stories.tsx', 'packages/a/lib/B.stories.tsx');

      expect(await find(pattern)).toEqual([
        'packages/a/lib/B.stories.tsx',
        'packages/a/src/A.stories.tsx',
      ]);
    }
  );

  it.each([
    ['story{1..3}.ts', ['story1.ts', 'story2.ts', 'story3.ts']],
    ['story{1..9..4}.ts', ['story1.ts', 'story5.ts', 'story9.ts']],
    ['story{{1..2},10}.ts', ['story1.ts', 'story10.ts', 'story2.ts']],
  ])('expands the range in %s', async (pattern, expected) => {
    addFiles(...Array.from({ length: 10 }, (_, index) => `packages/a/story${index + 1}.ts`));

    expect(await find(pattern)).toEqual(expected.map((file) => `packages/a/${file}`));
  });

  it('reads an empty brace choice as the current directory', async () => {
    addFiles('packages/a/src/A.stories.tsx', 'packages/a/lib/B.stories.tsx');

    expect(await find('{src,}/**/*.stories.tsx')).toEqual([
      'packages/a/lib/B.stories.tsx',
      'packages/a/src/A.stories.tsx',
    ]);
  });

  describe('above the current directory', () => {
    const a = 'packages/a/src/A.stories.tsx';
    const b = 'packages/b/B.stories.tsx';

    beforeEach(() => {
      addFiles(a, b);
      for (const ignored of ['node_modules/pkg', 'dist', 'build', 'storybook-static']) {
        addFiles(`packages/a/${ignored}/C.stories.tsx`, `packages/b/${ignored}/C.stories.tsx`);
      }
    });

    it.each([
      ['..', [a, b]],
      ['../**/*.stories.tsx', [a, b]],
      ['../b/B.stories.tsx', [b]],
      ['../{a,b}/**/*.stories.tsx', [a, b]],
      ['{src,../b}/**/*.stories.tsx', [a, b]],
      ['{src,..}/**/*.stories.tsx', [a, b]],
      ['src/../../b/**/*.stories.tsx', [b]],
      ['src/../../b', [b]],
    ])('finds the files of %s without the ignored ones', async (pattern, expected) => {
      expect(await find(pattern)).toEqual(expected);
    });

    it('finds the files of an absolute pattern without the ignored ones', async () => {
      expect(await find(`${root}/**/*.stories.tsx`)).toEqual([a, b]);
    });

    it.each(['node_modules/pkg', 'node_modules/pkg/**', '../b/dist/*.stories.tsx', '../b/build'])(
      'skips %s, also as an absolute pattern',
      async (pattern) => {
        await expect(findFiles(pattern)).rejects.toThrow('No files matched');
        await expect(findFiles(join(root, 'packages/a', pattern))).rejects.toThrow(
          'No files matched'
        );
      }
    );
  });

  it('finds files when the current directory is inside a directory named build', async () => {
    addFiles('build/app/src/A.stories.tsx');
    vi.mocked(process.cwd).mockReturnValue(join(root, 'build/app'));

    expect(await find(`${root}/build/app/src/**/*.stories.tsx`)).toEqual([
      'build/app/src/A.stories.tsx',
    ]);
  });

  it.each(['', '*/', '*/.', 'missing-*/../*.stories.tsx', 'missing/**/*.stories.tsx'])(
    'rejects "%s", which matches no files',
    async (glob) => {
      addFiles('packages/a/Button.stories.tsx');

      await expect(findFiles(glob)).rejects.toThrow('No files matched');
    }
  );
});
