import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';

import {
  COMMUNITY_FRAMEWORK_PACKAGES,
  resolveCommunityFrameworkRelease,
  communityPackageSpecifier,
  communityPackageVersion,
  isCommunityFrameworkPackage,
} from './community-frameworks.ts';

const packageManager = {
  latestVersion: vi.fn<JsPackageManager['latestVersion']>(),
};

const mockRegistry = (tags: Record<string, string | null>) => {
  packageManager.latestVersion.mockImplementation(async (spec) => tags[spec] ?? null);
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
  it.each(['11.0.0', '11.1.2'])(
    'installs latest for the stable Storybook %s when latest is on its major',
    async (storybookVersion) => {
      mockRegistry({
        'storybook-solidjs-vite@next': '11.2.0-next-20261201',
        'storybook-solidjs-vite': '11.0.0',
      });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', storybookVersion)
      ).resolves.toMatchObject({ tag: 'latest' });
    }
  );

  it.each(['11.0.0', '11.0.1', '11.1.2'])(
    'installs next for the stable Storybook %s when only next is on its major',
    async (storybookVersion) => {
      mockRegistry({
        'storybook-solidjs-vite@next': '11.0.0-next-20261201212654',
        'storybook-solidjs-vite': '10.7.4',
      });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', storybookVersion)
      ).resolves.toMatchObject({ tag: 'next' });
    }
  );

  it('returns the next version it installs for a stable Storybook', async () => {
    mockRegistry({
      'storybook-solidjs-vite@next': '11.0.0-next-20261201212654',
      'storybook-solidjs-vite': '10.7.4',
    });

    await expect(
      resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', '11.0.0')
    ).resolves.toEqual({ tag: 'next', version: '11.0.0-next-20261201212654' });
  });

  it('skips the latest lookup for a stable Storybook when next is not on its major', async () => {
    mockRegistry({ '@storybook-astro/framework@next': '1.1.0-beta.2' });

    await expect(
      resolveCommunityFrameworkRelease(packageManager, '@storybook-astro/framework', '11.0.0')
    ).resolves.toEqual({ tag: 'latest', version: null });
    expect(packageManager.latestVersion).toHaveBeenCalledTimes(1);
  });

  it('installs latest for a stable Storybook when the framework versions independently', async () => {
    mockRegistry({
      '@storybook-astro/framework@next': '1.1.0-beta.2',
      '@storybook-astro/framework': '1.0.0',
    });

    await expect(
      resolveCommunityFrameworkRelease(packageManager, '@storybook-astro/framework', '11.0.0')
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it('installs latest for a stable Storybook when next is on a newer major', async () => {
    mockRegistry({
      'storybook-solidjs-vite@next': '12.0.0-alpha.1',
      'storybook-solidjs-vite': '10.7.4',
    });

    await expect(
      resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', '11.0.0')
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it.each([
    ['there is no next dist-tag', { 'storybook-solidjs-vite': '10.7.4' }],
    ['the latest lookup fails', { 'storybook-solidjs-vite@next': '11.0.0-next-20261201212654' }],
  ])('installs latest for a stable Storybook when %s', async (_, tags) => {
    mockRegistry(tags);

    await expect(
      resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', '11.0.0')
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it.each(['11.0.0-alpha.6', '11.0.0-beta.1', '11.0.0-rc.1'])(
    'installs next for the Storybook prerelease %s when next is newer than latest',
    async (storybookVersion) => {
      mockRegistry({
        'storybook-solidjs-vite@next': '2.0.0-beta.3',
        'storybook-solidjs-vite': '1.4.0',
      });

      await expect(
        resolveCommunityFrameworkRelease(packageManager, 'storybook-solidjs-vite', storybookVersion)
      ).resolves.toMatchObject({ tag: 'next' });
    }
  );

  it('falls back to latest when the package has no next dist-tag', async () => {
    mockRegistry({ 'storybook-framework-qwik': '0.5.0' });

    await expect(
      resolveCommunityFrameworkRelease(packageManager, 'storybook-framework-qwik', '11.0.0-beta.1')
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it('falls back to latest when next is a leftover from an earlier release cycle', async () => {
    mockRegistry({
      '@storybook-astro/framework@next': '0.9.0-beta.2',
      '@storybook-astro/framework': '1.0.0',
    });

    await expect(
      resolveCommunityFrameworkRelease(
        packageManager,
        '@storybook-astro/framework',
        '11.0.0-beta.1'
      )
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it('falls back to latest when next and latest point to the same version', async () => {
    mockRegistry({
      '@storybook-astro/framework@next': '1.0.0',
      '@storybook-astro/framework': '1.0.0',
    });

    await expect(
      resolveCommunityFrameworkRelease(
        packageManager,
        '@storybook-astro/framework',
        '11.0.0-beta.1'
      )
    ).resolves.toMatchObject({ tag: 'latest' });
  });

  it('installs next when the latest lookup fails', async () => {
    mockRegistry({ '@storybook-astro/framework@next': '1.0.0-beta.1' });

    await expect(
      resolveCommunityFrameworkRelease(
        packageManager,
        '@storybook-astro/framework',
        '11.0.0-beta.1'
      )
    ).resolves.toMatchObject({ tag: 'next' });
  });
});

describe('communityPackageSpecifier', () => {
  beforeEach(() => {
    mockRegistry({
      '@storybook-astro/framework@next': '1.0.0-beta.1',
      '@storybook-astro/framework': '0.9.0',
    });
  });

  it('tags a community framework package for a Storybook prerelease', async () => {
    await expect(
      communityPackageSpecifier(packageManager, '@storybook-astro/framework', '11.0.0-beta.1')
    ).resolves.toBe('@storybook-astro/framework@next');
  });

  it('leaves a community framework package untagged for a stable Storybook', async () => {
    await expect(
      communityPackageSpecifier(packageManager, '@storybook-astro/framework', '11.0.0')
    ).resolves.toBe('@storybook-astro/framework');
  });

  it('keeps an explicitly requested version', async () => {
    await expect(
      communityPackageSpecifier(packageManager, '@storybook-astro/framework@0.8.0', '11.0.0-beta.1')
    ).resolves.toBe('@storybook-astro/framework@0.8.0');
    expect(packageManager.latestVersion).not.toHaveBeenCalled();
  });

  it('leaves monorepo and third-party packages unchanged', async () => {
    await expect(
      communityPackageSpecifier(packageManager, '@storybook/builder-vite', '11.0.0-beta.1')
    ).resolves.toBe('@storybook/builder-vite');
    await expect(communityPackageSpecifier(packageManager, 'react', '11.0.0-beta.1')).resolves.toBe(
      'react'
    );
    expect(packageManager.latestVersion).not.toHaveBeenCalled();
  });
});

describe('communityPackageVersion', () => {
  it('resolves the next version when init installs next', async () => {
    mockRegistry({
      'storybook-solidjs-vite@next': '11.0.0-next-20261201212654',
      'storybook-solidjs-vite': '10.7.4',
    });

    await expect(
      communityPackageVersion(packageManager, 'storybook-solidjs-vite', '11.0.0')
    ).resolves.toBe('11.0.0-next-20261201212654');
  });

  it('resolves the latest version when init installs latest', async () => {
    mockRegistry({
      '@storybook-astro/framework@next': '1.1.0-beta.2',
      '@storybook-astro/framework': '1.0.0',
    });

    await expect(
      communityPackageVersion(packageManager, '@storybook-astro/framework', '11.0.0')
    ).resolves.toBe('1.0.0');
  });

  it('resolves the next version for a Storybook prerelease', async () => {
    mockRegistry({
      '@storybook-astro/framework@next': '1.0.0-beta.1',
      '@storybook-astro/framework': '0.9.0',
    });

    await expect(
      communityPackageVersion(packageManager, '@storybook-astro/framework', '11.0.0-beta.1')
    ).resolves.toBe('1.0.0-beta.1');
  });

  it('resolves the latest version when the package has no next dist-tag', async () => {
    mockRegistry({ 'storybook-framework-qwik': '0.6.1' });

    await expect(
      communityPackageVersion(packageManager, 'storybook-framework-qwik', '11.0.0')
    ).resolves.toBe('0.6.1');
  });

  it('returns undefined when the registry lookup fails', async () => {
    mockRegistry({});

    await expect(
      communityPackageVersion(packageManager, 'storybook-solidjs-vite', '11.0.0')
    ).resolves.toBeUndefined();
  });

  it('returns undefined for packages released from the monorepo', async () => {
    await expect(
      communityPackageVersion(packageManager, '@storybook/react-vite', '11.0.0')
    ).resolves.toBeUndefined();
    expect(packageManager.latestVersion).not.toHaveBeenCalled();
  });
});
