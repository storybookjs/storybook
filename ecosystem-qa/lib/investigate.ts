import { execFileSync } from 'node:child_process';

import { z } from 'zod';

import { ghParse } from './github.ts';
import {
  mergedPrs,
  PR_LOG_FORMAT,
  rankSuspects,
  termsOf,
  type MergedPr,
  type Suspect,
} from './suspects.ts';
import type { Target } from './target.ts';

const STORYBOOK = 'storybookjs/storybook';

const RelatedIssue = z.object({ number: z.number(), title: z.string(), state: z.string() });

export interface Investigation {
  mergedPrs: number;
  suspects: Suspect[];
  buildPrs: { number: number; title: string }[];
  issues: z.infer<typeof RelatedIssue>[];
  problems: string[];
}

const merged = (cwd: string, range: string): MergedPr[] =>
  mergedPrs(
    execFileSync(
      'git',
      ['log', '--no-renames', '--diff-merges=first-parent', '--name-only', PR_LOG_FORMAT, range],
      { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
    )
  );

// GitHub accepts at most five OR operators in one search.
const SEARCH_TERMS = 6;

const looksLikeCode = (term: string) => /[a-z][A-Z]|[-_]|\d/.test(term);

const searchTerms = (finding: string) =>
  termsOf(finding)
    .toSorted((a, b) => Number(looksLikeCode(b)) - Number(looksLikeCode(a)))
    .slice(0, SEARCH_TERMS);

// Gather what a person who looks into a regression opens first. A part that cannot be read is named
// in `problems`, so an empty list never passes for "nothing found".
export const investigate = (
  monorepoDir: string,
  candidate: Target,
  control: string,
  finding: string
): Investigation => {
  const problems: string[] = [];
  const attempt = <T>(what: string, fallback: T, read: () => T): T => {
    try {
      return read();
    } catch (error) {
      problems.push(`${what}: ${(error as Error).message.split('\n')[0]}`);
      return fallback;
    }
  };
  const head = candidate.build ?? `v${candidate.version}`;
  const prs = attempt('The merged PRs could not be read', [], () => {
    const backported = new Set(merged(monorepoDir, `${head}..v${control}`).map((pr) => pr.number));
    return merged(monorepoDir, `v${control}..${head}`).filter((pr) => !backported.has(pr.number));
  });
  const terms = searchTerms(finding);
  return {
    mergedPrs: prs.length,
    suspects: rankSuspects(prs, finding),
    buildPrs: candidate.build
      ? attempt('The PR of the build could not be read', [], () =>
          ghParse(z.array(z.object({ number: z.number(), title: z.string() })), [
            'api',
            `repos/${STORYBOOK}/commits/${candidate.build}/pulls`,
          ])
        )
      : [],
    issues:
      terms.length > 0
        ? attempt(
            'The related issues could not be searched',
            [],
            () =>
              ghParse(z.object({ items: z.array(RelatedIssue) }), [
                'api',
                '--method',
                'GET',
                'search/issues',
                '-f',
                `q=repo:${STORYBOOK} is:issue ${terms.map((term) => `"${term}"`).join(' OR ')}`,
                '-F',
                'per_page=8',
              ]).items
          )
        : [],
    problems,
  };
};
