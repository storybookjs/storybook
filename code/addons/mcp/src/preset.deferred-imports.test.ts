import { expect, test, vi } from 'vitest';

// A factory that throws is the only way to fail on import; `spy: true` mocks still load the module.
vi.mock('./dev-server.ts', () => {
  throw new Error('the MCP dev server must load only when experimental_devServer runs');
});

test('loads the MCP preset without the MCP dev server', async () => {
  await expect(import('./preset.ts')).resolves.toBeDefined();
});
