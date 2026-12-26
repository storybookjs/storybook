export interface MergedPr {
  number: number;
  title: string;
  files: string[];
}

export interface Suspect {
  number: number;
  title: string;
  // The words of the finding that the PR's title or files hold, the heaviest first.
  matches: string[];
}

// The format of `git log` that `mergedPrs` reads, to be used with --name-only.
export const PR_LOG_FORMAT = '--format=%x00%s%x01%b%x01';

const PR_NUMBER = /^Merge pull request #(\d+) from (\S+)|\(#(\d+)\)$/;

export const mergedPrs = (log: string): MergedPr[] =>
  log
    .split('\0')
    .slice(1)
    .flatMap((entry) => {
      const [subject = '', body = '', files = ''] = entry.split('\x01');
      const [, merged, branch, squashed] = PR_NUMBER.exec(subject.trim()) ?? [];
      const number = Number(merged ?? squashed);
      const title = (merged ? body.trim().split('\n')[0] : subject) || (branch ?? subject);
      // A release PR repeats every change of its window.
      return number && !title.startsWith('Release:')
        ? [
            {
              number,
              title,
              files: files.split('\n').filter(Boolean),
            },
          ]
        : [];
    });

const COMMON = new Set(
  'after also before error exits fails failed from have import into matching missing node_modules only project story storybook that their this upgrade upgraded version when with without'.split(
    ' '
  )
);

// `dry-run`, `dryRun` and `dry_run` name one thing.
const keyOf = (text: string): string => text.toLowerCase().replaceAll(/[-_]/g, '');

export const termsOf = (text: string): string[] => {
  const words = new Map<string, string>();
  for (const word of [...text.split(/[^A-Za-z0-9_-]+/), ...text.split(/[^A-Za-z0-9_]+/)]) {
    const key = keyOf(word);
    if (/[a-z]/.test(key) && key.length >= 4 && !COMMON.has(key) && !words.has(key)) {
      words.set(key, word);
    }
  }
  return [...words]
    .filter(([key]) => !words.has(key.replace(/s$/, '')) || !key.endsWith('s'))
    .map(([, word]) => word);
};

const TITLE_WEIGHT = 3;

// Rank the PRs by the words they share with the finding. A word that few PRs hold weighs more, and
// one in a title more than one in a path.
export const rankSuspects = (prs: MergedPr[], finding: string, limit = 5): Suspect[] => {
  const texts = prs.map((pr) => ({
    title: keyOf(pr.title),
    files: keyOf(pr.files.join('\n')),
    // A PR that touches many files holds most words by chance.
    fileWeight: 1 / Math.log2(pr.files.length + 2),
  }));
  const terms = termsOf(finding).map((term) => {
    const key = keyOf(term);
    const holders = texts.filter(({ title, files }) => title.includes(key) || files.includes(key));
    return { term, key, weight: Math.log((prs.length + 1) / Math.max(1, holders.length)) };
  });
  return prs
    .map((pr, index) => {
      const { title, files, fileWeight } = texts[index]!;
      const held = terms
        .map(({ term, key, weight }) => ({
          term,
          score: title.includes(key)
            ? TITLE_WEIGHT * weight
            : files.includes(key)
              ? fileWeight * weight
              : 0,
        }))
        .filter(({ score }) => score > 0)
        .toSorted((a, b) => b.score - a.score);
      return { pr, held, score: held.reduce((sum, { score }) => sum + score, 0) };
    })
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ pr, held }) => ({
      number: pr.number,
      title: pr.title,
      matches: held.map(({ term }) => term),
    }));
};
