#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { join } from 'node:path';

if (existsSync(join(import.meta.dirname, '../../../../node_modules/.modules.yaml'))) {
  await import('./cli.ts');
} else {
  console.log(
    JSON.stringify({
      ok: false,
      refused: 'The dependencies are not installed.',
      next: 'Run pnpm install in the repository root.',
    })
  );
  process.exitCode = 2;
}
