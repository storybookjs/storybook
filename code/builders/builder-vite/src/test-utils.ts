import { Buffer } from 'node:buffer';

import type { ModuleExports } from 'storybook/internal/types';

import type { Plugin } from 'vite';

const GENERATED_CODE_PREFIX = 'virtual:generated-code/';

/**
 * Serves the module that {@link importGeneratedCode} encodes in its id. The tests run generated code
 * without writing it to disk, and because Vite loads it, `vi.doMock` serves the modules it imports.
 */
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

/** Imports generated code as a module, through {@link generatedCodePlugin}. */
export function importGeneratedCode(code: string): Promise<ModuleExports> {
  return import(
    /* @vite-ignore */ `${GENERATED_CODE_PREFIX}${Buffer.from(code).toString('base64url')}`
  );
}
