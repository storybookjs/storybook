#!/usr/bin/env node
// Stands in for `docker` and `gh` in the tests of tools/sandbox-image.sh: a registry and its
// attestations kept in the JSON file $REGISTRY_STAND_IN_STATE, which also records each call.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const statePath = process.env.REGISTRY_STAND_IN_STATE;
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const [tool, ...args] = process.argv.slice(2);
state.calls.push([tool, ...args]);
const end = (status, { stdout = '', stderr = '' } = {}) => {
  writeFileSync(statePath, JSON.stringify(state, null, 2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exit(status);
};
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const command = `${tool} ${args.slice(0, 2).join(' ')}`;

if (command === 'gh attestation verify') {
  const digest = args[2].split('@')[1];
  const found = state.attested[digest];
  const verified =
    found &&
    valueOf('--repo') === found.repository &&
    valueOf('--cert-identity') ===
      `https://github.com/${found.repository}/${found.workflow}@${found.ref}` &&
    valueOf('--source-ref') === found.ref;
  end(verified ? 0 : 1, verified ? {} : { stderr: 'X Verification failed\n' });
} else if (tool === 'docker' && args[0] === 'login') {
  readFileSync(0);
  end(0, { stdout: 'Login Succeeded\n' });
} else if (tool === 'docker' && args[0] === 'build') {
  state.builds.push({ args, dockerfile: readFileSync(0, 'utf8') });
  end(0);
} else if (tool === 'docker' && args[0] === 'push') {
  const name = args[1];
  const digest = `sha256:${createHash('sha256').update(`${name} ${state.calls.length}`).digest('hex')}`;
  state.tags[name] = digest;
  end(0, { stdout: `${name.split(':').at(-1)}: digest: ${digest} size: 1234\n` });
} else if (command === 'docker buildx imagetools') {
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
  end(2, { stderr: `The registry stand-in does not know ${tool} ${args.join(' ')}\n` });
}
