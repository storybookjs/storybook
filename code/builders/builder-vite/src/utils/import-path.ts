import { normalize, relative, resolve } from 'pathe';

// In the story index's form: './src/Foo.stories.js' or '../src/Foo.stories.js'
export function toImportPath(path: string): string {
  // Resolve to an absolute path first. pathe's `relative()` resolves a relative `to`
  // argument against `process.cwd()` as returned by pathe's own `cwd()`, which leaves a
  // lowercase Windows drive letter as-is, while the `from` argument gets its drive letter
  // upper-cased. So when Storybook is started from a lowercase drive letter (e.g. `c:\...`),
  // `relative()` decides the paths are on different drives and returns an absolute path
  // instead of a relative one, which then never matches the story index's import path.
  // Resolving both sides to absolute paths first makes the casing consistent.
  // See https://github.com/storybookjs/storybook/issues/38062
  const relativePath = normalize(relative(process.cwd(), resolve(process.cwd(), path)));
  return relativePath.startsWith('../') ? relativePath : `./${relativePath}`;
}
