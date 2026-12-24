import path from 'node:path';

import { join } from 'path';

export { BEFORE_SANDBOX_NPM_MIN_VERSION } from './npm-constants.ts';

export const GENERATED_MARKER = '.generated';
export const AFTER_DIR_NAME = 'after-storybook';
export const BEFORE_DIR_NAME = 'before-storybook';

// __dirname on purpose: Playwright transpiles importers of this file (e.g.
// code/e2e-sandbox/*.spec.ts) to CommonJS, where import.meta is a syntax
// error. Keep this module free of ESM-only globals.
export const ROOT_DIRECTORY = join(__dirname, '..', '..');
export const SCRIPTS_DIRECTORY = join(ROOT_DIRECTORY, 'scripts');
export const CODE_DIRECTORY = join(ROOT_DIRECTORY, 'code');
export const PACKS_DIRECTORY = join(ROOT_DIRECTORY, 'packs');
export const REPROS_DIRECTORY = join(ROOT_DIRECTORY, 'repros');

export const SANDBOX_DIRECTORY =
  process.env.STORYBOOK_SANDBOX_ROOT && path.isAbsolute(process.env.STORYBOOK_SANDBOX_ROOT)
    ? process.env.STORYBOOK_SANDBOX_ROOT
    : join(ROOT_DIRECTORY, process.env.STORYBOOK_SANDBOX_ROOT || '../storybook-sandboxes');

export const JUNIT_DIRECTORY = join(ROOT_DIRECTORY, 'test-results');

export const LOCAL_REGISTRY_URL = 'http://localhost:6001';
export const SCRIPT_TIMEOUT = 5 * 60 * 1000;
