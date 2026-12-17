import { describe, expect, it, vi } from 'vitest';

vi.mock('@storybook/react-vite/preset', () => ({
  viteFinal: vi.fn(async (config) => config),
}));

vi.mock('vite-plugin-storybook-nextjs', () => ({
  default: vi.fn(() => ({ name: 'mock-nextjs-plugin' })),
}));

const { viteFinal } = await import('./preset.ts');

const makeOptions = (experimentalRSC: boolean) =>
  ({
    presets: {
      apply: vi.fn(async (key: string) => {
        if (key === 'features') {
          return { experimentalRSC };
        }
        if (key === 'frameworkOptions') {
          return {};
        }
        return {};
      }),
    },
  }) as unknown as Parameters<typeof viteFinal>[1];

describe('nextjs-vite viteFinal RSC aliases', () => {
  it('adds JSX runtime aliases when experimentalRSC is enabled', async () => {
    const result = await viteFinal({}, makeOptions(true));
    const alias = (result as { resolve?: { alias?: Record<string, string> } }).resolve?.alias;

    expect(alias).toBeDefined();
    expect(alias?.['react/jsx-runtime']).toContain('rsc/jsx-runtime');
    expect(alias?.['react/jsx-dev-runtime']).toContain('rsc/jsx-dev-runtime');
    expect(alias?.['sb-original/react/jsx-runtime']).toBeDefined();
    expect(alias?.['sb-original/react/jsx-dev-runtime']).toBeDefined();
  });

  it('does not add JSX runtime aliases when experimentalRSC is disabled', async () => {
    const result = await viteFinal({}, makeOptions(false));
    const alias = (result as { resolve?: { alias?: Record<string, string> } }).resolve?.alias;

    expect(alias?.['react/jsx-runtime']).toBeUndefined();
    expect(alias?.['react/jsx-dev-runtime']).toBeUndefined();
    expect(alias?.['sb-original/react/jsx-runtime']).toBeUndefined();
    expect(alias?.['sb-original/react/jsx-dev-runtime']).toBeUndefined();
  });
});
