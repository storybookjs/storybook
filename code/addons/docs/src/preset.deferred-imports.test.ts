import { expect, test, vi } from 'vitest';

// A factory that throws is the only way to fail on import; `spy: true` mocks still load the module.
vi.mock('./csf-plugin/index.ts', () => {
  throw new Error('the CSF plugin must load only when a builder hook runs');
});

test('loads the Docs preset without the CSF plugin', async () => {
  await expect(import('./preset.ts')).resolves.toBeDefined();
});
