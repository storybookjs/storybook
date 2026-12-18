import { beforeEach, describe, expect, it, vi } from 'vitest';

const vitePluginStorybookNextjsMock = vi.fn(() => ({ name: 'mock-nextjs-plugin' }));

vi.mock('@storybook/react-vite/preset', () => ({
  viteFinal: vi.fn(async (config) => config),
}));

vi.mock('vite-plugin-storybook-nextjs', () => ({
  default: vitePluginStorybookNextjsMock,
}));

const { viteFinal: rawViteFinal } = await import('./preset.ts');
const viteFinal = rawViteFinal as NonNullable<typeof rawViteFinal>;

const makeOptions = (experimentalRSC: boolean) =>
  ({
    presets: {
      apply: vi.fn(async (key: string) => {
        if (key === 'features') {
          return { experimentalRSC };
        }
        return {};
      }),
    },
  }) as unknown as Parameters<typeof viteFinal>[1];

describe('nextjs-vite viteFinal RSC JSX runtime', () => {
  beforeEach(() => {
    vitePluginStorybookNextjsMock.mockClear();
  });

  it('passes jsxRuntime shims to vite-plugin-storybook-nextjs when experimentalRSC is enabled', async () => {
    await viteFinal({}, makeOptions(true));

    expect(vitePluginStorybookNextjsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        jsxRuntime: {
          jsxRuntime: expect.stringContaining('rsc/jsx-runtime'),
          jsxDevRuntime: expect.stringContaining('rsc/jsx-dev-runtime'),
        },
      })
    );
  });

  it('does not pass jsxRuntime shims when experimentalRSC is disabled', async () => {
    await viteFinal({}, makeOptions(false));

    expect(vitePluginStorybookNextjsMock).toHaveBeenCalledWith(
      expect.not.objectContaining({
        jsxRuntime: expect.anything(),
      })
    );
  });
});
