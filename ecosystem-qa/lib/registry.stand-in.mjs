#!/usr/bin/env node
// Stands in for `docker` in the tests of tools/sandbox-image.sh: a registry kept in the JSON file
// $REGISTRY_STAND_IN_STATE, which also records each call and each build.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const statePath = process.env.REGISTRY_STAND_IN_STATE;
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const args = process.argv.slice(2);
state.calls.push(args);
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2));
const end = (status, { stdout = '', stderr = '' } = {}) => {
  save();
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exit(status);
};
const valueOf = (flag) => args[args.indexOf(flag) + 1];

if (args[0] === 'login') {
  readFileSync(0);
  end(0, { stdout: 'Login Succeeded\n' });
} else if (args[0] === 'build') {
  state.builds.push({ args, dockerfile: readFileSync(0, 'utf8') });
  end(0);
} else if (args[0] === 'push') {
  const name = args[1];
  const digest = `sha256:${createHash('sha256').update(`${name} ${state.calls.length}`).digest('hex')}`;
  state.tags[name] = digest;
  end(0, { stdout: `${name.split(':').at(-1)}: digest: ${digest} size: 1234\n` });
} else if (args[0] === 'buildx' && args[1] === 'imagetools' && args[2] === 'inspect') {
  const name = args[3];
  if (state.inspectError) {
    end(1, { stderr: `ERROR: ${state.inspectError}\n` });
  } else if (!state.tags[name]) {
    end(1, { stderr: `ERROR: ${name}: not found\n` });
  } else {
    end(0, {
      stdout: valueOf('--format')
        ? `${state.tags[name]}\n`
        : `Name: ${name}\nDigest: ${state.tags[name]}\n`,
    });
  }
} else {
  end(2, { stderr: `The registry stand-in does not know docker ${args.join(' ')}\n` });
}
