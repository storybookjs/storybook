export const code = (value: string) => `\`${value}\``;
export const uncode = (cell: string): string => {
  const match = /^`([^`]+)`$/.exec(cell);
  if (!match) {
    throw new Error(`expected a value in backticks, found "${cell}"`);
  }
  return match[1]!;
};
// GitHub links no bare `#36137` in a Markdown file, so every reference carries its URL.
const githubLink = (kind: 'pull' | 'issues') => (number: number) =>
  `[#${number}](https://github.com/storybookjs/storybook/${kind}/${number})`;
export const prCell = githubLink('pull');
export const issueLink = githubLink('issues');
const unPr = (cell: string): number => {
  const number = Number(/^\[#(\d+)\]/.exec(cell)?.[1]);
  if (!number || cell !== prCell(number)) {
    throw new Error(`expected a PR like ${prCell(36137)}, found "${cell}"`);
  }
  return number;
};
export const prsCell = (prs: number[]) => prs.map(prCell).join(', ');
export const unPrs = (cell: string): number[] => (cell === '' ? [] : cell.split(/,\s*/).map(unPr));
export const repoCell = (repo: string, commit: string) =>
  `[${repo}](https://github.com/${repo}/tree/${commit})`;
export const unRepoCell = (cell: string): { repo: string; commit: string } => {
  const [, repo = '', commit = ''] = /^\[([^\]]*)\]\(.*\/tree\/([^/)]*)\)$/.exec(cell) ?? [];
  if (cell !== repoCell(repo, commit)) {
    throw new Error(
      `expected a repo linked to its commit like ${repoCell('owner/repo', '<commit>')}, found "${cell}"`
    );
  }
  return { repo, commit };
};
export const fail = (message: string): never => {
  throw new Error(message);
};
export const numberOrText = (cell: string): unknown => (/^\d+$/.test(cell) ? Number(cell) : cell);
export const orNull = (cell: string) => (cell === '' ? null : cell);
