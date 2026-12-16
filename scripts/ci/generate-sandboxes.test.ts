import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

describe.skipIf(process.platform === 'win32')('sandbox publication', () => {
  const workflow = new URL('../../.github/workflows/generate-sandboxes.yml', import.meta.url);
  const steps: { name: string; run: string }[] = parse(readFileSync(workflow, 'utf8')).jobs.generate
    .steps;
  const publish = steps.find(({ name }) => name === 'Publish')!;

  it.each([
    ['main', 'yarn', '', true],
    ['main', 'pnpm', '', false],
    ['main', 'pnpm', 'true', true],
    ['next', 'pnpm', '', true],
  ] as const)(
    'branch %s with %s and PNPM_MAIN_SANDBOXES="%s" publishes: %s',
    (branch, pm, enabled, expected) => {
      const output = execFileSync('/bin/bash', ['-ec', `${pm}() { echo "$1"; }\n${publish.run}`], {
        encoding: 'utf8',
        env: { PATH: '', BRANCH: branch, PM: pm, PNPM_MAIN_SANDBOXES: enabled },
      });
      expect(output.includes('publish-sandboxes')).toBe(expected);
    }
  );
});
