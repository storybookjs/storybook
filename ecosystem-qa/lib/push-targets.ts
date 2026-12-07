import { cycleRepo } from './cycle.ts';

// A GitHub App installation token belongs to one owner, so each org the filer may push to has its own token.
const PUSH_TOKEN_ENV = {
  storybookjs: 'ECOSYSTEM_QA_PUSH_TOKEN',
  'storybook-tmp': 'ECOSYSTEM_QA_PUSH_TOKEN_STORYBOOK_TMP',
} as const;

const ownerOf = (repo: string): string => repo.split('/')[0] ?? '';

const hasPushToken = (owner: string): owner is keyof typeof PUSH_TOKEN_ENV =>
  Object.hasOwn(PUSH_TOKEN_ENV, owner);

export const canPushTo = (repo: string): boolean => hasPushToken(ownerOf(repo));

export const pushTokenEnv = (repo: string): string => {
  const owner = ownerOf(repo);
  if (!hasPushToken(owner)) {
    throw new Error(`No push token is configured for the owner of "${repo}".`);
  }
  return PUSH_TOKEN_ENV[owner];
};

// The filing job makes one push token per org, limited to the repos it may push to in that org.
export const pushReposByOwner = (entries: { repo: string; pushTo?: string }[]) => {
  const repos = [...new Set(entries.map(cycleRepo))].sort();
  return Object.keys(PUSH_TOKEN_ENV).map((owner) => ({
    owner,
    names: repos
      .filter((repo) => ownerOf(repo) === owner)
      .map((repo) => repo.slice(owner.length + 1)),
  }));
};
