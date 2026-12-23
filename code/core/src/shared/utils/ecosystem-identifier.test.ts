import { describe, expect, it } from 'vitest';

import {
  TOKEN_PACKAGES,
  VRT_PACKAGES,
  globToRegex,
  isStylingPackage,
  matchesPackagePattern,
} from './ecosystem-identifier.ts';

describe('ecosystem-identifier', () => {
  describe('TOKEN_PACKAGES', () => {
    it.each([
      'style-dictionary',
      'style-dictionary-utils',
      '@kanso-labs/unplugin-style-dictionary',
      '@terrazzo/cli',
      '@tokens-studio/sd-transforms',
      '@specifyapp/sdk',
      '@supernovaio/cli',
    ])('matches %s without classifying it as styling', (name) => {
      expect(matchesPackagePattern(name, TOKEN_PACKAGES)).toBe(true);
      expect(isStylingPackage(name)).toBe(false);
    });

    it.each(['@terrazzo-extra/cli', '@supernova/cli', 'tailwindcss', 'unrelated-package'])(
      'does not match %s',
      (name) => {
        expect(matchesPackagePattern(name, TOKEN_PACKAGES)).toBe(false);
      }
    );
  });

  describe('VRT_PACKAGES', () => {
    it.each([
      '@alwaysmeticulous/cli',
      '@vizzly-testing/vitest',
      '@lambdatest/smartui-storybook',
      '@applitools/eyes-selenium',
      '@percy/cli-extra',
      '@chromatic-com/playwright',
      '@alwaysmeticulous/recorder-loader',
      '@alwaysmeticulous/recorder-plugin',
      '@applitools/eyes-cypress',
      '@applitools/eyes-playwright',
      '@applitools/eyes-storybook',
      '@argos-ci/cli',
      '@argos-ci/playwright',
      '@argos-ci/storybook',
      '@blazediff/core',
      '@lambdatest/smartui-cli',
      '@percy/cli',
      '@percy/playwright',
      '@percy/storybook',
      '@saucelabs/visual',
      '@saucelabs/visual-playwright',
      '@visual-regression-tracker/agent-playwright',
      '@visual-regression-tracker/sdk-js',
      '@vizzly-testing/cli',
      '@vizzly-testing/honeydiff',
      'backstopjs',
      'chromatic',
      'happo',
      'happo.io',
      'jest-image-snapshot',
      'loki',
      'lost-pixel',
      'reg-cli',
      'reg-suit',
      'sherlo',
      'testplane',
    ])('matches %s', (name) => {
      expect(matchesPackagePattern(name, VRT_PACKAGES)).toBe(true);
    });

    it.each([
      'diffy',
      'visualrunner',
      'odiff-bin',
      '@wdio/visual-service',
      '@wdio/cli',
      '@playwright/test',
      '@playwright/experimental-ct-react',
      'playwright',
      'jest',
      'some-chromatic-package',
      'happoXio',
      '@unrelated/cli',
      '@percy-extra/cli',
      '@vizzly-testing-extra/cli',
      'percy/cli',
      '@lambdatest/node-tunnel',
      '@lambdatest/selenium-driver',
      '@lambdatest/playwright-node-sdk',
      '@saucelabs/testcomposer',
      '@saucelabs/bin-wrapper',
    ])('does not match %s', (name) => {
      expect(matchesPackagePattern(name, VRT_PACKAGES)).toBe(false);
    });
  });

  describe('globToRegex', () => {
    it('should convert exact match patterns', () => {
      const regex = globToRegex('jest');
      expect(regex.test('jest')).toBe(true);
      expect(regex.test('jest-dom')).toBe(false);
      expect(regex.test('@jest/core')).toBe(false);
    });

    it('should convert wildcard patterns with *', () => {
      const regex = globToRegex('*playwright*');
      expect(regex.test('playwright')).toBe(true);
      expect(regex.test('@playwright/test')).toBe(true);
      expect(regex.test('some-playwright-package')).toBe(true);
      expect(regex.test('jest')).toBe(false);
    });

    it('should convert scoped package patterns', () => {
      const regex = globToRegex('@vitest/*');
      expect(regex.test('@vitest/ui')).toBe(true);
      expect(regex.test('@vitest/coverage-v8')).toBe(true);
      expect(regex.test('vitest')).toBe(false);
      expect(regex.test('@jest/vitest')).toBe(false);
    });

    it('should convert prefix wildcard patterns', () => {
      const regex = globToRegex('wdio*');
      expect(regex.test('wdio')).toBe(true);
      expect(regex.test('wdio-webdriverio')).toBe(true);
      expect(regex.test('webdriverio')).toBe(false);
    });

    it('should handle multiple wildcards', () => {
      const regex = globToRegex('*-router-*');
      expect(regex.test('react-router-dom')).toBe(true);
      expect(regex.test('vue-router-core')).toBe(true);
      expect(regex.test('router')).toBe(false);
      expect(regex.test('my-router')).toBe(false);
    });

    it('should escape special regex characters', () => {
      const regex = globToRegex('react-router');
      expect(regex.test('react-router')).toBe(true);
      expect(regex.test('react(router)')).toBe(false);
    });

    it('should handle path-like patterns', () => {
      const regex = globToRegex('*/router');
      expect(regex.test('@reach/router')).toBe(true);
      expect(regex.test('@remix-run/router')).toBe(true);
      expect(regex.test('router')).toBe(false);
      expect(regex.test('some/router')).toBe(true);
    });

    it('should handle complex patterns with multiple wildcards', () => {
      const regex = globToRegex('@tanstack/*-router');
      expect(regex.test('@tanstack/react-router')).toBe(true);
      expect(regex.test('@tanstack/vue-router')).toBe(true);
      expect(regex.test('@tanstack/router')).toBe(false);
      expect(regex.test('tanstack/react-router')).toBe(false);
    });
  });

  describe('matchesPackagePattern', () => {
    it('should return true when package matches any pattern', () => {
      const patterns = ['jest', 'vitest', '@testing-library/*'];
      expect(matchesPackagePattern('jest', patterns)).toBe(true);
      expect(matchesPackagePattern('vitest', patterns)).toBe(true);
      expect(matchesPackagePattern('@testing-library/react', patterns)).toBe(true);
    });

    it('should return false when package matches no patterns', () => {
      const patterns = ['jest', 'vitest', '@testing-library/*'];
      expect(matchesPackagePattern('cypress', patterns)).toBe(false);
      expect(matchesPackagePattern('mocha', patterns)).toBe(false);
    });

    it('should handle empty patterns array', () => {
      expect(matchesPackagePattern('any-package', [])).toBe(false);
    });

    it('should handle complex glob patterns', () => {
      const patterns = ['*playwright*', '@vitest/*', 'wdio*'];
      expect(matchesPackagePattern('playwright', patterns)).toBe(true);
      expect(matchesPackagePattern('@playwright/test', patterns)).toBe(true);
      expect(matchesPackagePattern('@vitest/ui', patterns)).toBe(true);
      expect(matchesPackagePattern('wdio', patterns)).toBe(true);
      expect(matchesPackagePattern('wdio-webdriverio', patterns)).toBe(true);
      expect(matchesPackagePattern('jest', patterns)).toBe(false);
    });
  });
});
