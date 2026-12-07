import { readFileSync } from 'node:fs';

import { discoveredEntries } from './plan-runs.ts';
import type { Plan } from './plan-schema.ts';
import { Catalog, type CatalogEntry } from './schema.ts';

export const loadEntries = (plan?: Plan): CatalogEntry[] =>
  Catalog.parse([
    ...JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8')),
    ...(plan ? discoveredEntries(plan) : []),
  ]);
