import { existsSync } from 'node:fs';

// The first import of every entry point. Without this project's own install, Node finds some of its
// dependencies in the repo root in another major version, and the run fails far from the cause.
if (!existsSync(new URL('../node_modules', import.meta.url))) {
  throw new Error(
    'ecosystem-qa is not installed. Run `yarn --cwd ecosystem-qa install` from the repo root.'
  );
}
