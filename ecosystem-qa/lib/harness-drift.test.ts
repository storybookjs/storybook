import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const SCRIPT = fileURLToPath(new URL('../tools/harness-drift.sh', import.meta.url));
const WORKFLOW = new URL('../../.github/workflows/ecosystem-qa.yml', import.meta.url);

describe('harness-drift.sh', () => {
  // Windows cannot exec a shell script, so the runner only executes the drift check on POSIX.
  it.skipIf(process.platform === 'win32')(
    'compares the paths that start the workflow for a pull request',
    () => {
      const workflow = z
        .object({ on: z.object({ pull_request: z.object({ paths: z.array(z.string()) }) }) })
        .parse(parse(readFileSync(WORKFLOW, 'utf8')));
      const compared = execFileSync(SCRIPT, ['--paths'], { encoding: 'utf8' }).trim().split('\n');

      expect(compared.toSorted()).toEqual(workflow.on.pull_request.paths.toSorted());
    }
  );
});
