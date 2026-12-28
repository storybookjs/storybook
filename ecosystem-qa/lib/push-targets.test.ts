import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import { loadEntries } from './catalog.ts';
import { cycleRepo } from './cycle.ts';
import { canPushTo, pushReposByOwner, pushTokenEnv } from './push-targets.ts';

describe('pushTokenEnv', () => {
  it('names only variables that the file job sets for the filer', () => {
    const workflow = z
      .object({
        jobs: z.object({
          file: z.object({
            steps: z.array(
              z.object({
                id: z.string().optional(),
                env: z.record(z.string(), z.string()).optional(),
              })
            ),
          }),
        }),
      })
      .parse(
        parse(
          readFileSync(
            new URL('../../.github/workflows/ecosystem-qa-sweep.yml', import.meta.url),
            'utf8'
          )
        )
      );
    const filer = workflow.jobs.file.steps.find((step) => step.id === 'file');
    const set = Object.keys(filer?.env ?? {});
    const needed = loadEntries().map((entry) => pushTokenEnv(cycleRepo(entry)));
    expect(set).toEqual(expect.arrayContaining(needed));
  });

  it('names the secret of the repo owner', () => {
    expect(pushTokenEnv('storybookjs/mealdrop')).toBe('ECOSYSTEM_QA_PUSH_TOKEN');
    expect(pushTokenEnv('storybook-tmp/twenty')).toBe('ECOSYSTEM_QA_PUSH_TOKEN_STORYBOOK_TMP');
  });

  it.each(['twentyhq/twenty', 'toString/x'])('throws for %s, whose owner has no secret', (repo) => {
    expect(() => pushTokenEnv(repo)).toThrow(/No push token is configured/);
    expect(canPushTo(repo)).toBe(false);
  });
});

describe('pushReposByOwner', () => {
  it('lists the repo names of each org, pushTo before repo', () => {
    expect(
      pushReposByOwner([
        { repo: 'twentyhq/twenty', pushTo: 'storybook-tmp/twenty' },
        { repo: 'storybookjs/mealdrop' },
        { repo: 'storybookjs/mealdrop' },
        { repo: 'chakra-ui/chakra-ui' },
      ])
    ).toEqual([
      { owner: 'storybookjs', names: ['mealdrop'] },
      { owner: 'storybook-tmp', names: ['twenty'] },
    ]);
  });
});
