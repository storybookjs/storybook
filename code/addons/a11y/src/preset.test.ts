import { describe, expect, it } from 'vitest';

import pkg from '../package.json' with { type: 'json' };
import { optimizeViteDeps } from './preset.ts';

describe('optimizeViteDeps', () => {
  it('pre-bundles axe-core, resolved through this package', () => {
    expect(optimizeViteDeps).toContain(`${pkg.name} > axe-core`);
  });

  it('keeps axe-core a direct dependency, which the nested form needs to resolve', () => {
    expect(pkg.dependencies).toHaveProperty('axe-core');
  });
});
