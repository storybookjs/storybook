import type { Task } from '../task.ts';
import { exec } from '../utils/exec.ts';
import { prepareSandbox } from '../prepare-sandbox.ts';

export const smokeTest: Task = {
  description: 'Run the smoke tests of a sandbox',
  dependsOn: ['sandbox'],
  async ready() {
    return false;
  },
  async run({ sandboxDir, key }, { dryRun, debug, link }) {
    await prepareSandbox({ key, link, sandboxDir, dryRun, debug });
    console.log(`smoke testing in ${sandboxDir}`);

    return exec(`pnpm storybook --smoke-test`, { cwd: sandboxDir }, { dryRun, debug });
  },
};
