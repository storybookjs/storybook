import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const ROOT = join(import.meta.dirname, '../../../..');
export const CODE_DIR = join(ROOT, 'code');
export const VERIFY_DIR = join(ROOT, '.cache/verify');

/** The driver will not do this. `next` tells the agent what to do instead. */
export class Refusal extends Error {
  readonly next: string;
  constructor(message: string, next: string) {
    super(message);
    this.next = next;
  }
}

export function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

export function writeJson(path: string, value: unknown, flag: 'w' | 'wx' = 'w') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag });
}

/** Poll until `probe` returns a value. Returns undefined at the deadline. */
export async function poll<T>(probe: () => T | Promise<T>, timeout: number) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await probe();
    if (value || Date.now() > deadline) {
      return value || undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
