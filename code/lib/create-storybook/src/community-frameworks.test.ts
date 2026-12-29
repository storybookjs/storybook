import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';

import {
  COMMUNITY_FRAMEWORK_PACKAGES,
  createCommunityFrameworkResolver,
  isCommunityFrameworkPackage,
  resolveCommunityFrameworkRelease,
} from './community-frameworks.ts';

const packageManager = {
  latestVersion: vi.fn<JsPackageManager['latestVersion']>(),
};

// Keys are a package name, `name@tag`, or `name@range` for a lookup with a version constraint
const mockRegistry = (tags: Record<string, string | null>) => {
  packageManager.latestVersion.mockImplementation(
    async (spec, constraint) => tags[constraint ? `${spec}@${constraint}` : spec] ?? null
  );
};

const SOLID_ON_11 = {
  'storybook-solidjs-vite': '10.7.4',
  'storybook-solidjs-vite@^11.0.0-0': '11.0.0-next-20261201212654',
  'storybook-solidjs-vite@next': '11.0.0-next-20261201212654',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('COMMUNITY_FRAMEWORK_PACKAGES', () => {
  it('lists every package storybook init installs from outside the monorepo', () => {
    expect([...COMMUNITY_FRAMEWORK_PACKAGES].sort()).toMatchInlineSnapshot(`
      [
        "@analogjs/storybook-angular",
        "@nuxtjs/storybook",
        "@storybook-astro/framework",
        "@storybook-vue/nuxt",
        "storybook-framework-qwik",
        "storybook-html-rsbuild",
        "storybook-react-rsbuild",
        "storybook-solidjs-vite",
        "storybook-vue3-rsbuild",
        "storybook-web-components-rsbuild",
      ]
    `);
  });

  it('does not include packages released from the monorepo', () => {
    expect(isCommunityFrameworkPackage('@storybook/react-vite')).toBe(false);
    expect(isCommunityFrameworkPackage('storybook')).toBe(false);
    expect(isCommunityFrameworkPackage('@storybook/builder-vite')).toBe(false);
  });
});

describe('resolveCommunityFrameworkRelease', () => {
  describe('on a stable Storybook', () => {
    it.each(['11.0.0', '11.1.2'])(
      'installs latest for Storybook %s when latest is on its major',
      async (storybookVersion) => {
        mockRegistry({ 'storybook-solidjs-vite': '11.0.0' });

        await expect(
          resolveCommunityFrameworkRelease(
            packageManager,
            'storybook-solidjs-vite',
            storybookVersion
          )
        ).resolves.toEqual({ specifier: 'storybook-solidjs-vite', version: '11.0.0' });
        expect(packageManager.latestVersion).toHaveBeenCalledTimes(1);
      }
    );

    it.each(['11.0.0', '11.0.1', '11.1.2'])(
      'pins Storybook %s to the highest release on its major when latest lags',
      async (storybookVersion) => {
        mockRegistry(SOLID_ON_11);

        await expect(
          resolveCommunityFrameworkRelease(
            packageManager,
            'storybook-solidjs-vite',
            storybookVersion
          )
        ).resolves.toEqual({
          specifier: 'storybook-solidjs-vite@^11.0.0-next-20261201212654',
          version: '11.0.0-next-20261201212654',
        });
      }
    );

    it('pins Nuxt to its Storybook 11 alpha while latest is on Storybook 10', async () => {
      mockRegistry({
        '@nuxtjs/storybook': '10.0.4',
        '@nuxtjs/storybook@^11.0.0-0': '11.0.0-alpha.2',
      });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, '@nuxtjs/storybook', '11.0.0')
      ).resolves.toEqual({
        specifier: '@nuxtjs/storybook@^11.0.0-alpha.2',
        version: '11.0.0-alpha.2',
      });
    });

    it('keeps the Storybook major after next moves on to the following major', async () => {
      mockRegistry({ ...SOLID_ON_11, 'storybook-solidjs-vite@next': '12.0.0-next.1' });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', '11.0.0')
      ).resolves.toMatchObject({ version: '11.0.0-next-20261201212654' });
    });

    it('installs latest when the framework versions independently of Storybook', async () => {
      mockRegistry({
        '@storybook-astro/framework': '1.19.1',
        '@storybook-astro/framework@next': '1.16.0-next.0',
      });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, '@storybook-astro/framework', '11.0.0')
      ).resolves.toEqual({ specifier: '@storybook-astro/framework', version: '1.19.1' });
    });

    it.each([
      ['the latest lookup fails', { 'storybook-solidjs-vite@^11.0.0-0': '11.0.0-next.1' }],
      [
        'the registry returns something that is not a version',
        { 'storybook-solidjs-vite': '"10.7.4"' },
      ],
    ])('installs latest when %s', async (_, tags) => {
      mockRegistry(tags);

      await expect(
        resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', '11.0.0')
      ).resolves.toEqual({ specifier: 'storybook-solidjs-vite', version: null });
    });
  });

  describe('on a Storybook prerelease', () => {
    it.each(['11.0.0-alpha.6', '11.0.0-beta.1', '11.0.0-rc.1'])(
      'installs next for Storybook %s when next is newer than latest',
      async (storybookVersion) => {
        mockRegistry({
          'storybook-solidjs-vite@next': '2.0.0-beta.3',
          'storybook-solidjs-vite': '1.4.0',
        });

        await expect(
          resolveCommunityFrameworkRelease(
            packageManager,
            'storybook-solidjs-vite',
            storybookVersion
          )
        ).resolves.toEqual({ specifier: 'storybook-solidjs-vite@next', version: '2.0.0-beta.3' });
      }
    );

    it('falls back to latest when the package has no next dist-tag', async () => {
      mockRegistry({ 'storybook-framework-qwik': '0.5.0' });

      await expect(
        resolveCommunityFrameworkRelease(
          packageManager,
          'storybook-framework-qwik',
          '11.0.0-beta.1'
        )
      ).resolves.toEqual({ specifier: 'storybook-framework-qwik', version: null });
    });

    it.each([
      ['a leftover from an earlier release cycle', '0.9.0-beta.2'],
      ['the same version as latest', '1.0.0'],
    ])('falls back to latest when next is %s', async (_, nextVersion) => {
      mockRegistry({
        '@storybook-astro/framework@next': nextVersion,
        '@storybook-astro/framework': '1.0.0',
      });

      await expect(
        resolveCommunityFrameworkRelease(
          packageManager,
          '@storybook-astro/framework',
          '11.0.0-beta.1'
        )
      ).resolves.toEqual({ specifier: '@storybook-astro/framework', version: '1.0.0' });
    });

    it('installs next when the latest lookup fails', async () => {
      mockRegistry({ '@storybook-astro/framework@next': '1.0.0-beta.1' });

      await expect(
        resolveCommunityFrameworkRelease(
          packageManager,
          '@storybook-astro/framework',
          '11.0.0-beta.1'
        )
      ).resolves.toMatchObject({ specifier: '@storybook-astro/framework@next' });
    });
  });
});

describe('createCommunityFrameworkResolver', () => {
  describe('specifier', () => {
    it('pins a lagging community framework package for a stable Storybook', async () => {
      mockRegistry(SOLID_ON_11);
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.1');

      await expect(resolver.specifier('storybook-solidjs-vite')).resolves.toBe(
        'storybook-solidjs-vite@^11.0.0-next-20261201212654'
      );
    });

    it('tags a community framework package for a Storybook prerelease', async () => {
      mockRegistry({
        '@storybook-astro/framework@next': '1.0.0-beta.1',
        '@storybook-astro/framework': '0.9.0',
      });
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0-beta.1');

      await expect(resolver.specifier('@storybook-astro/framework')).resolves.toBe(
        '@storybook-astro/framework@next'
      );
    });

    it('keeps an explicitly requested version', async () => {
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0-beta.1');

      await expect(resolver.specifier('@storybook-astro/framework@0.8.0')).resolves.toBe(
        '@storybook-astro/framework@0.8.0'
      );
      expect(packageManager.latestVersion).not.toHaveBeenCalled();
    });

    it('leaves monorepo and third-party packages unchanged', async () => {
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0-beta.1');

      await expect(resolver.specifier('@storybook/builder-vite')).resolves.toBe(
        '@storybook/builder-vite'
      );
      await expect(resolver.specifier('react')).resolves.toBe('react');
      expect(packageManager.latestVersion).not.toHaveBeenCalled();
    });
  });

  describe('version', () => {
    it('returns the version of the release it installs', async () => {
      mockRegistry(SOLID_ON_11);
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0');

      await expect(resolver.version('storybook-solidjs-vite')).resolves.toBe(
        '11.0.0-next-20261201212654'
      );
    });

    it('looks up latest when the release did not resolve a version', async () => {
      mockRegistry({ 'storybook-framework-qwik': '0.6.1' });
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0-beta.1');

      await expect(resolver.version('storybook-framework-qwik')).resolves.toBe('0.6.1');
    });

    it('returns undefined when the registry lookup fails', async () => {
      mockRegistry({});
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0');

      await expect(resolver.version('storybook-solidjs-vite')).resolves.toBeUndefined();
    });

    it('returns undefined for packages released from the monorepo', async () => {
      const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0');

      await expect(resolver.version('@storybook/react-vite')).resolves.toBeUndefined();
      expect(packageManager.latestVersion).not.toHaveBeenCalled();
    });
  });

  it('resolves each package once, so install and examples agree after a flaky lookup', async () => {
    let failNext = true;
    packageManager.latestVersion.mockImplementation(async (spec, constraint) => {
      if (constraint && failNext) {
        failNext = false;
        return null;
      }
      return constraint ? '11.0.0-next-20261201212654' : '10.7.4';
    });
    const resolver = createCommunityFrameworkResolver(packageManager, '11.0.0');

    await expect(resolver.specifier('storybook-solidjs-vite')).resolves.toBe(
      'storybook-solidjs-vite'
    );
    await expect(resolver.version('storybook-solidjs-vite')).resolves.toBe('10.7.4');
  });
});
