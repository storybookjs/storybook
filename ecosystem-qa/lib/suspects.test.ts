import { describe, expect, it } from 'vitest';

import { mergedPrs, rankSuspects, termsOf } from './suspects.ts';

const entry = (subject: string, body: string, ...files: string[]) =>
  `\0${subject}\x01${body}\x01\n\n${files.join('\n')}\n`;

describe('mergedPrs', () => {
  it('reads merged and squashed PRs and leaves out release PRs and other commits', () => {
    const log = [
      entry('Merge pull request #12 from me/fix', 'Core: Fix the tabs\n', 'code/core/tabs.ts'),
      entry('Docs: Explain tabs (#13)', '', 'docs/tabs.mdx'),
      entry('Merge pull request #14 from me/release', 'Release: 11.1.0-alpha.1', 'CHANGELOG.md'),
      entry('Merge branch next into fix', ''),
    ].join('');

    expect(mergedPrs(log)).toEqual([
      { number: 12, title: 'Core: Fix the tabs', files: ['code/core/tabs.ts'] },
      { number: 13, title: 'Docs: Explain tabs (#13)', files: ['docs/tabs.mdx'] },
    ]);
  });
});

describe('termsOf', () => {
  it('keeps each distinctive word once, whatever its case or plural', () => {
    expect(termsOf('No matching export for FlexBar: flexbar, exports, a11y')).toEqual([
      'export',
      'FlexBar',
      'a11y',
    ]);
  });
});

describe('rankSuspects', () => {
  const prs = [
    { number: 1, title: 'Core: Tidy the manifests handler', files: ['code/core/manifests.ts'] },
    { number: 2, title: 'Core: Speed up docgen', files: ['code/core/docgen.ts'] },
    { number: 3, title: 'Core: Speed up docgen in manifests', files: ['code/core/manifests.ts'] },
    { number: 4, title: 'UI: Move the sidebar', files: ['code/core/sidebar.ts'] },
  ];

  it('puts the PR that shares the most distinctive words first and says which', () => {
    expect(rankSuspects(prs, 'docgen writes no manifests')).toMatchObject([
      { number: 3, matches: ['docgen', 'manifests'] },
      { number: 1 },
      { number: 2 },
    ]);
  });

  it('finds a hyphenated word that the PR writes in camel case', () => {
    const pr = { number: 5, title: 'CLI: Respect dryRun', files: ['code/cli/run.ts'] };

    expect(rankSuspects([...prs, pr], 'it ignores --dry-run')).toMatchObject([{ number: 5 }]);
  });

  it('puts a PR that touches many files behind a small one with the same word', () => {
    const large = {
      number: 6,
      title: 'Build: Move everything',
      files: ['code/core/sidebar.ts', ...Array.from({ length: 500 }, (_, i) => `code/${i}.ts`)],
    };
    const small = { number: 7, title: 'UI: Fix focus', files: ['code/core/sidebar.ts'] };

    expect(rankSuspects([large, small], 'the sidebar jumps')).toMatchObject([
      { number: 7 },
      { number: 6 },
    ]);
  });

  it('names no PR when none shares a word with the finding', () => {
    expect(rankSuspects(prs, 'Accordion loses focus')).toEqual([]);
  });
});
