import { existsSync } from 'node:fs';

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';
import { Feature, SupportedLanguage } from 'storybook/internal/types';

import { join } from 'pathe';

import { DependencyCollector } from '../../dependency-collector.ts';
import { TelemetryService } from '../../services/TelemetryService.ts';
import nuxtGenerator from './index.ts';

vi.mock('node:module', { spy: true });
vi.mock('node:fs', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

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
    vi.mocked(createRequire).mockImplementation(() => {
      throw new Error('Nuxt not installed');
    });
    vi.mocked(existsSync).mockReturnValue(false);
    vi.mocked(logger.info).mockImplementation(() => {});
  });

  it('uses Nuxt configured app/ even with existing root components', async () => {
    vi.mocked(existsSync).mockImplementation((path) => path === join(process.cwd(), 'components'));
    const resolve = vi
      .fn()
      .mockReturnValue(fileURLToPath(new URL('./kit.fixture.ts', import.meta.url)));
    vi.mocked(createRequire).mockReturnValue({ resolve } as unknown as NodeJS.Require);

    const { result } = await configure(new Set<Feature>());

    expect(result.extraMain.stories).toEqual([
      '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
    ]);
    expect(result.componentsDestinationPath).toBe('./app/components');
  });

  it('keeps root stories when Nuxt 3 uses app/ for router options', async () => {
    vi.mocked(existsSync).mockImplementation((path) =>
      ['app', 'app/router.options.ts', 'components'].some(
        (dir) => path === join(process.cwd(), dir)
      )
    );

    const { result } = await configure(new Set([Feature.DOCS]));

    expect(result.extraMain.stories).toEqual([
      '../components/**/*.mdx',
      '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
    ]);
    expect(result.componentsDestinationPath).toBe('./components');
  });

  it.each([
    {
      label: 'Nuxt 3 root layout with docs',
      hasAppDir: false,
      features: new Set([Feature.DOCS]),
      expectedStories: [
        '../components/**/*.mdx',
        '../components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
      ],
      expectedDestination: './components',
    },
    {
      label: 'Nuxt 3 root layout without docs',
      hasAppDir: false,
      features: new Set<Feature>(),
      expectedStories: ['../components/**/*.stories.@(js|jsx|ts|tsx|mdx)'],
      expectedDestination: './components',
    },
    {
      label: 'Nuxt 4 app/ layout with docs',
      hasAppDir: true,
      features: new Set([Feature.DOCS]),
      expectedStories: [
        '../app/components/**/*.mdx',
        '../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)',
      ],
      expectedDestination: './app/components',
    },
    {
      label: 'Nuxt 4 app/ layout without docs',
      hasAppDir: true,
      features: new Set<Feature>(),
      expectedStories: ['../app/components/**/*.stories.@(js|jsx|ts|tsx|mdx)'],
      expectedDestination: './app/components',
    },
  ])(
    'selects the matching layout globs and destination for $label',
    async ({ hasAppDir, features, expectedStories, expectedDestination }) => {
      vi.mocked(existsSync).mockReturnValue(hasAppDir);

      const { result } = await configure(features);

      expect(existsSync).toHaveBeenCalledWith(join(process.cwd(), 'app'));
      expect(result.extraMain.stories).toEqual(expectedStories);
      expect(result.componentsDestinationPath).toBe(expectedDestination);
    }
  );
});
