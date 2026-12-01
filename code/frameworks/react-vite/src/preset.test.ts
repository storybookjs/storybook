import { describe, expect, it, vi } from 'vitest';

const { deprecate } = vi.hoisted(() => ({ deprecate: vi.fn() }));

vi.mock('storybook/internal/node-logger', () => ({ deprecate }));

vi.mock('@joshwooding/vite-plugin-react-docgen-typescript', () => ({
  default: () => ({ name: 'vite:react-docgen-typescript' }),
}));

import { viteFinal } from './preset.ts';

const createPresets = () => ({
  apply: vi.fn(async (name: string) => {
    if (name === 'features') {
      return {};
    }

    if (name === 'typescript') {
      return { reactDocgen: 'react-docgen-typescript' };
    }

    return {};
  }),
});

describe('viteFinal', () => {
  it('runs react-docgen-typescript before Vite strips TypeScript syntax', async () => {
    const config = await viteFinal({ plugins: [] }, { presets: createPresets() } as any);
    const plugin = (config.plugins as any[]).find(
      (entry) => entry?.name === 'vite:react-docgen-typescript'
    );

    expect(plugin).toMatchObject({ enforce: 'pre' });
  });

  it('interpolates the configured docgen option in the deprecation warning', async () => {
    deprecate.mockClear();

    await viteFinal({ plugins: [] }, { presets: createPresets() } as any);

    expect(deprecate).toHaveBeenCalledWith(
      expect.stringContaining("typescript.reactDocgen: 'react-docgen-typescript'")
    );
    expect(deprecate.mock.calls[0]?.[0]).not.toContain('${reactDocgenOption}');
  });
});
