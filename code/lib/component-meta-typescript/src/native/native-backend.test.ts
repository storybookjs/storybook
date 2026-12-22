import { createRequire } from 'node:module';

import { dirname, join } from 'pathe';
import { describe, expect, it } from 'vitest';

import { findCompilerCli } from './native-backend.ts';

const packageDir = (name: string) =>
  dirname(createRequire(import.meta.url).resolve(`${name}/package.json`));

describe('findCompilerCli', () => {
  it('finds `tsc` in TypeScript 7.1', () => {
    expect(findCompilerCli(packageDir('typescript-native'))).toBe(
      join(packageDir('typescript-native'), 'bin/tsc')
    );
  });

  it('finds the `tsrs` command in tsrs', () => {
    expect(findCompilerCli(packageDir('tsrs'))).toBe(join(packageDir('tsrs'), 'bin/tsrs'));
  });
});
