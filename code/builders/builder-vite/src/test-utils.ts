import { Buffer } from 'node:buffer';

import type { ModuleExports } from 'storybook/internal/types';

import type { Plugin } from 'vite';

const GENERATED_CODE_PREFIX = 'virtual:generated-code/';

// Vite loads the generated code, so `vi.doMock` serves the modules it imports and nothing is written
// to disk
export function generatedCodePlugin(): Plugin {
  return {
    name: 'storybook:generated-code',
    resolveId(id) {
      return id.startsWith(GENERATED_CODE_PREFIX) ? `\0${id}` : undefined;
    },
    load(id) {
      return id.startsWith(`\0${GENERATED_CODE_PREFIX}`)
        ? Buffer.from(id.slice(GENERATED_CODE_PREFIX.length + 1), 'base64url').toString()
        : undefined;
    },
  };
}

export function importGeneratedCode(code: string): Promise<ModuleExports> {
  return import(
    /* @vite-ignore */ `${GENERATED_CODE_PREFIX}${Buffer.from(code).toString('base64url')}`
  );
}
