import { readFileSync } from 'node:fs';

// The fixture plan of 11.0, at its own version or at another one. At another version every text
// that names the fixture's version names that one, so the plan still passes check.
export const fixturePlanAt = (version?: string): string => {
  const text = readFileSync(new URL('./plan.fixture.md', import.meta.url), 'utf8');
  const own = /^\| Version \| (\S+) \|$/m.exec(text)?.[1];
  if (!own) {
    throw new Error('The fixture plan has no Version row.');
  }
  return version ? text.replaceAll(own, version) : text;
};
