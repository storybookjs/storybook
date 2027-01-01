import { beforeEach, describe, expect, it, vi } from 'vitest';

import { existsSync } from 'node:fs';

import { Feature, SupportedLanguage } from 'storybook/internal/types';

import { DependencyCollector } from '../../dependency-collector.ts';
import { TelemetryService } from '../../services/TelemetryService.ts';
import nuxtGenerator from './index.ts';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
}));

vi.mock('storybook/internal/node-logger', () => ({
  logger: { info: vi.fn() },
}));

describe('NUXT generator module', () => {
  const telemetryService = new TelemetryService();

  const createPackageManager = () =>
    ({
      runPackageCommand: vi.fn().mockResolvedValue(undefined),
    }) as any;

  const configure = async (features: Set<Feature>) => {
    const packageManager = createPackageManager();
    const result = await nuxtGenerator.configure(packageManager, {
      framework: nuxtGenerator.metadata.framework as any,
      renderer: nuxtGenerator.metadata.renderer,
      builder: nuxtGenerator.metadata.builderOverride as any,
      language: SupportedLanguage.TYPESCRIPT,
      telemetryService,
      features,
      dependencyCollector: new DependencyCollector(),
      yes: true,
    });
    return { packageManager, result };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(existsSync).mockReturnValue(false);
  });

  it('emits both Nuxt 3 and Nuxt 4 globs, keeps root destination when app/ is absent', async () => {
    const { result } = await configure(new Set([Feature.DOCS]));

    expect(result.extraMain.stories).toEqual([
      '../components/**/*.mdx',
      '../app/components/**/*.mdx',
      '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
      '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
    ]);
    expect(result.componentsDestinationPath).toBe('./components');
  });

  it('omits mdx globs without the docs feature but keeps both story globs', async () => {
    const { result } = await configure(new Set([]));

    expect(result.extraMain.stories).toEqual([
      '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
      '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
    ]);
    expect(result.componentsDestinationPath).toBe('./components');
  });

  it('points copied components at app/components when an app/ dir is present (Nuxt 4)', async () => {
    vi.mocked(existsSync).mockReturnValue(true);

    const { result } = await configure(new Set([Feature.DOCS]));

    expect(existsSync).toHaveBeenCalledWith(expect.stringContaining('app'));
    expect(result.extraMain.stories).toContain(
      '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)'
    );
    expect(result.extraMain.stories).toContain(
      '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)'
    );
    expect(result.componentsDestinationPath).toBe('./app/components');
  });
});
