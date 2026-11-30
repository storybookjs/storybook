import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PackageJson } from 'storybook/internal/types';

import { analyzeEcosystemPackages, getSafeVersionSpecifier } from './get-known-packages.ts';
import { getActualPackageVersion } from './package-json.ts';

vi.mock(import('./package-json.ts'), { spy: true });

const projectDir = '/workspace/apps/web';

describe('get-known-packages', () => {
  beforeEach(() => {
    vi.mocked(getActualPackageVersion).mockImplementation(async (pkg: string) => ({
      name: pkg,
      version: '1.0.0',
    }));
  });

  describe('getSafeVersionSpecifier', () => {
    it('should return the version specifier with operator', () => {
      expect(getSafeVersionSpecifier('^1.0.0')).toBe('^1.0.0');
      expect(getSafeVersionSpecifier('~1.0.0')).toBe('~1.0.0');
      expect(getSafeVersionSpecifier('1.0.0')).toBe('1.0.0');
      expect(getSafeVersionSpecifier('1.0.0-beta.0')).toBe('1.0.0'); // prerelease versions are stripped off
      expect(getSafeVersionSpecifier('latest')).toBe('latest');
      expect(getSafeVersionSpecifier('*')).toBe('latest');
      expect(getSafeVersionSpecifier('file:../some/path')).toBe('custom-protocol');
      expect(getSafeVersionSpecifier(undefined)).toBe(null);
    });
  });

  describe('analyzeEcosystemPackages', () => {
    it('resolves test, VRT and bundler versions from the given project directory', async () => {
      await analyzeEcosystemPackages(
        {
          devDependencies: {
            vitest: '^3.0.0',
            chromatic: '^11.0.0',
            vite: '^6.0.0',
          },
        },
        projectDir
      );

      expect(getActualPackageVersion).toHaveBeenCalledWith('vitest', projectDir);
      expect(getActualPackageVersion).toHaveBeenCalledWith('chromatic', projectDir);
      expect(getActualPackageVersion).toHaveBeenCalledWith('vite', projectDir);
    });

    it('reports general test runners separately from image snapshot testing', async () => {
      const result = await analyzeEcosystemPackages(
        {
          devDependencies: {
            '@playwright/test': '^1.0.0',
            jest: '^1.0.0',
            'jest-image-snapshot': '^1.0.0',
          },
        },
        projectDir
      );

      expect(result.testPackages).toEqual({
        '@playwright/test': '1.0.0',
        jest: '1.0.0',
      });
      expect(result.vrtPackages).toEqual({ 'jest-image-snapshot': '1.0.0' });
    });

    it('reports VRT packages across dependency groups with resolved versions', async () => {
      const result = await analyzeEcosystemPackages(
        {
          dependencies: { '@percy/cli': '^1.0.0' },
          devDependencies: { chromatic: '^2.0.0', '@vizzly-testing/vitest': '^1.0.0' },
          peerDependencies: { '@vizzly-testing/honeydiff': '^3.0.0' },
        },
        projectDir
      );

      expect(result.vrtPackages).toEqual({
        '@percy/cli': '1.0.0',
        chromatic: '1.0.0',
        '@vizzly-testing/honeydiff': '1.0.0',
        '@vizzly-testing/vitest': '1.0.0',
      });
      expect(result.testPackages).toBeUndefined();
    });

    it('keeps playwright and vitest VRT adapters out of the test group', async () => {
      const result = await analyzeEcosystemPackages(
        {
          devDependencies: {
            '@playwright/test': '^1.0.0',
            vitest: '^1.0.0',
            '@chromatic-com/vitest': '^1.0.0',
            '@vizzly-testing/vitest': '^1.0.0',
            '@percy/playwright': '^1.0.0',
            '@lambdatest/playwright-node-sdk': '^1.0.0',
            '@saucelabs/testcomposer': '^1.0.0',
          },
        },
        projectDir
      );

      expect(result.testPackages).toEqual({
        '@playwright/test': '1.0.0',
        vitest: '1.0.0',
        '@lambdatest/playwright-node-sdk': '1.0.0',
      });
      expect(result.vrtPackages).toEqual({
        '@chromatic-com/vitest': '1.0.0',
        '@vizzly-testing/vitest': '1.0.0',
        '@percy/playwright': '1.0.0',
      });
    });

    it('reports Chromatic packages in the VRT group without adding a test group', async () => {
      const result = await analyzeEcosystemPackages(
        {
          devDependencies: { chromatic: '^2.0.0', '@chromatic-com/storybook': '^1.0.0' },
        },
        projectDir
      );

      expect(result).toEqual({
        vrtPackages: { chromatic: '1.0.0', '@chromatic-com/storybook': '1.0.0' },
      });
    });

    it('falls back to sanitized declared versions for unresolved VRT packages', async () => {
      vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
        name,
        version: null,
      }));

      const result = await analyzeEcosystemPackages(
        {
          devDependencies: {
            '@percy/cli': '^1.2.3',
            'happo.io': 'workspace:*',
            'lost-pixel': 'latest',
          },
        },
        projectDir
      );

      expect(result.vrtPackages).toEqual({
        '@percy/cli': '^1.2.3',
        'happo.io': 'custom-protocol',
        'lost-pixel': 'latest',
      });
    });

    it('omits the VRT group when no VRT packages match', async () => {
      const result = await analyzeEcosystemPackages(
        {
          devDependencies: { vitest: '^1.0.0', '@percy-extra/cli': '^1.0.0' },
        },
        projectDir
      );

      expect(result).not.toHaveProperty('vrtPackages');
    });

    it('should analyze test packages with actual versions', async () => {
      const packageJson: PackageJson = {
        dependencies: {
          jest: '29.0.0',
          vitest: '1.0.0',
          playwright: '1.30.0',
          '@testing-library/react': '1.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(getActualPackageVersion).toHaveBeenCalled();

      expect(result.testPackages).toEqual({
        jest: '1.0.0',
        vitest: '1.0.0',
        playwright: '1.0.0',
        '@testing-library/react': '1.0.0',
      });
    });

    it('should analyze bundler packages with actual versions', async () => {
      const packageJson: PackageJson = {
        devDependencies: {
          webpack: '5.90.0',
          vite: '^5.0.0',
          '@rsbuild/core': '1.0.0',
          '@parcel/core': '2.0.0',
          eslint: '9.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(result.bundlerPackages).toEqual({
        webpack: '1.0.0',
        vite: '1.0.0',
        '@rsbuild/core': '1.0.0',
        '@parcel/core': '1.0.0',
      });
    });

    it('should analyze ecosystem packages in a single packageJson with multiple groups', async () => {
      const packageJson: PackageJson = {
        dependencies: {
          // styling
          tailwindcss: '3.0.0',
          'styled-components': '6.0.0',
          emotion: '11.0.0',
          '@stylexjs/stylex': '0.15.4',
          '@stylexjs/postcss-plugin': '0.15.4',
          // state management
          redux: '4.0.0',
          'react-redux': '8.0.0',
          zustand: '4.0.0',
          // data fetching
          axios: '1.0.0',
          '@tanstack/react-query': '4.0.0',
          'react-query': '3.0.0',
          // UI library
          '@mui/material': '5.0.0',
          antd: '5.0.0',
          '@headlessui/react': '1.0.0',
          // i18n
          i18next: '22.0.0',
          'react-i18next': '12.0.0',
          'next-intl': '2.0.0',
          // router
          'react-router-dom': '6.0.0',
          'react-router': '6.0.0',
          '@tanstack/react-router': '1.0.0',
          'expo-router': '2.0.0',
          wouter: '3.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);
      expect(result.stylingPackages).toEqual({
        emotion: '11.0.0',
        tailwindcss: '3.0.0',
        'styled-components': '6.0.0',
        '@stylexjs/stylex': '0.15.4',
        '@stylexjs/postcss-plugin': '0.15.4',
      });

      expect(result.stateManagementPackages).toEqual({
        redux: '4.0.0',
        'react-redux': '8.0.0',
        zustand: '4.0.0',
      });

      expect(result.dataFetchingPackages).toEqual({
        axios: '1.0.0',
        '@tanstack/react-query': '4.0.0',
        'react-query': '3.0.0',
      });

      expect(result.uiLibraryPackages).toEqual({
        '@mui/material': '5.0.0',
        antd: '5.0.0',
        '@headlessui/react': '1.0.0',
      });

      expect(result.i18nPackages).toEqual({
        i18next: '22.0.0',
        'react-i18next': '12.0.0',
        'next-intl': '2.0.0',
      });

      expect(result.routerPackages).toEqual({
        'react-router-dom': '6.0.0',
        'react-router': '6.0.0',
        '@tanstack/react-router': '1.0.0',
        'expo-router': '2.0.0',
        wouter: '3.0.0',
      });
    });

    it('should handle packages with scoped names and subpaths', async () => {
      const packageJson: PackageJson = {
        dependencies: {
          '@testing-library/react': '13.0.0',
          '@testing-library/jest-dom': '5.0.0',
          '@emotion/react': '11.0.0',
          '@emotion/styled': '11.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(result.testPackages).toEqual({
        '@testing-library/react': '1.0.0',
        '@testing-library/jest-dom': '1.0.0',
      });

      expect(result.stylingPackages).toEqual({
        '@emotion/react': '11.0.0',
        '@emotion/styled': '11.0.0',
      });
    });

    it('should handle glob pattern matching for packages', async () => {
      const packageJson: PackageJson = {
        dependencies: {
          '@vitest/ui': '1.0.0',
          '@vitest/coverage-v8': '1.0.0',
          vitest: '1.0.0',
          playwright: '1.30.0',
          'some-other-package': '1.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(result.testPackages).toEqual({
        '@vitest/ui': '1.0.0',
        '@vitest/coverage-v8': '1.0.0',
        vitest: '1.0.0',
        playwright: '1.0.0',
      });
    });

    it('should handle special version specifiers', async () => {
      vi.mocked(getActualPackageVersion).mockImplementation(async (pkg: string) => ({
        name: pkg,
        version: 'file:../some/path',
      }));

      const packageJson: PackageJson = {
        dependencies: {
          '@testing-library/react': 'file:../some/path',
          '@emotion/react': 'latest',
          'styled-components': '*',
          tailwindcss: 'workspace:*',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(result.testPackages).toEqual({
        '@testing-library/react': 'custom-protocol',
      });

      expect(result.stylingPackages).toEqual({
        '@emotion/react': 'latest',
        'styled-components': 'latest',
        tailwindcss: 'custom-protocol',
      });
    });

    it('should return empty object when no matching packages are found', async () => {
      const packageJson: PackageJson = {
        dependencies: {
          'some-random-package': '1.0.0',
          'another-package': '2.0.0',
        },
      };

      const result = await analyzeEcosystemPackages(packageJson, projectDir);

      expect(result).toEqual({});
    });
  });
});
