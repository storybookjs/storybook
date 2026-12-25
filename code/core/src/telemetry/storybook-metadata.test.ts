import path from 'node:path';

import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getStorybookInfo, isCI, loadMainConfig } from 'storybook/internal/common';
import {
  type PackageJson,
  type StorybookConfig,
  SupportedBuilder,
  SupportedFramework,
  SupportedRenderer,
} from 'storybook/internal/types';

import { detect } from 'package-manager-detector';

import { type Settings, globalSettings } from '../cli/globalSettings.ts';
import { detectAgent } from './detect-agent.ts';
import { getApplicationFileCount } from '../telemetry/get-application-file-count.ts';
import { analyzeEcosystemPackages } from '../telemetry/get-known-packages.ts';
import { getMonorepoType } from '../shared/utils/get-monorepo-type.ts';
import { getPackageManagerInfo } from '../telemetry/get-package-manager-info.ts';
import { getPortableStoriesFileCount } from '../telemetry/get-portable-stories-usage.ts';
import {
  getActualPackageJson,
  getActualPackageVersion,
  getActualPackageVersions,
} from './package-json.ts';
import { getFrameworkInfoFromSource } from './get-framework-info.ts';
import { getHasNextCustomWebpack } from './get-has-next-custom-webpack.ts';
import {
  computeStorybookMetadata,
  getStorybookMetadata,
  metaFrameworks,
  sanitizeAddonName,
} from './storybook-metadata.ts';

vi.mock(import('../cli/globalSettings.ts'), { spy: true });
vi.mock('./detect-agent.ts', () => ({
  detectAgent: vi.fn().mockReturnValue(undefined),
}));
vi.mock(import('./package-json.ts'), { spy: true });
vi.mock(import('./get-has-next-custom-webpack.ts'), { spy: true });
vi.mock(import('../shared/utils/get-monorepo-type.ts'), { spy: true });
vi.mock(import('./get-framework-info.ts'), { spy: true });
vi.mock(import('./get-package-manager-info.ts'), { spy: true });
vi.mock(import('./get-portable-stories-usage.ts'), { spy: true });
vi.mock(import('./get-application-file-count.ts'), { spy: true });
vi.mock(import('./get-known-packages.ts'), { spy: true });
vi.mock(import('package-manager-detector'), { spy: true });
vi.mock(import('storybook/internal/common'), { spy: true });

const packageJsonMock: PackageJson = {
  name: 'some-user-project',
  version: 'x.x.x',
};

const packageJsonPath = process.cwd();

const mainJsMock: StorybookConfig = {
  stories: [],
};

const defaultInfo = {
  framework: SupportedFramework.REACT_VITE,
  renderer: SupportedRenderer.REACT,
  builder: SupportedBuilder.VITE,
  frameworkPackage: '@storybook/react-vite',
  rendererPackage: '@storybook/react',
  builderPackage: '@storybook/builder-vite',
  addons: [],
  mainConfig: {
    stories: [],
  },
  mainConfigPath: '',
  previewConfigPath: '',
  managerConfigPath: '',
  version: 'x.x.x',
};

beforeEach(() => {
  vi.mocked(getStorybookInfo).mockImplementation(async () => defaultInfo);

  vi.mocked(detect).mockImplementation(async () => ({
    name: 'yarn',
    version: '3.1.1',
    agent: 'yarn@berry',
  }));

  vi.mocked(getMonorepoType).mockImplementation(() => 'Nx');

  vi.mocked(getPackageManagerInfo).mockImplementation(async () => ({
    type: 'yarn',
    version: '3.1.1',
    agent: 'yarn@berry',
    nodeLinker: 'node_modules',
  }));

  vi.mocked(getPortableStoriesFileCount).mockImplementation(async () => 5);

  vi.mocked(getApplicationFileCount).mockImplementation(async () => 10);

  vi.mocked(analyzeEcosystemPackages).mockImplementation(async () => ({
    testPackages: { jest: 'x.x.x' },
    vrtPackages: { '@percy/cli': '1.0.0' },
    stylingPackages: { tailwindcss: '3.0.0' },
    routerPackages: { 'react-router-dom': '^6.0.0' },
    stateManagementPackages: { redux: '4.0.0' },
    dataFetchingPackages: { axios: '>=1.0.0' },
    uiLibraryPackages: { '@mui/material': '5.0.0' },
    i18nPackages: { i18next: '22.0.0' },
  }));

  vi.mocked(getActualPackageJson).mockImplementation(async () => ({
    dependencies: {
      '@storybook/react': 'x.x.x',
      '@storybook/builder-vite': 'x.x.x',
    },
  }));

  vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
    name,
    version: 'x.x.x',
  }));

  vi.mocked(getActualPackageVersions).mockImplementation((packages) =>
    Promise.all(Object.keys(packages).map(getActualPackageVersion))
  );
});

const originalSep = path.sep;

describe('storybook-metadata', () => {
  let cwdSpy: MockInstance;
  beforeEach(() => {
    // @ts-expect-error the property is read only but we can change it for testing purposes
    path.sep = originalSep;
  });

  afterEach(() => {
    cwdSpy?.mockRestore();
    // @ts-expect-error the property is read only but we can change it for testing purposes
    path.sep = originalSep;
  });

  describe('sanitizeAddonName', () => {
    it('special addon names', () => {
      const addonNames = [
        '@storybook/preset-create-react-app',
        'storybook-addon-deprecated/register',
        'storybook-addon-ends-with-js/register.js',
        '@storybook/addon-knobs/preset',
        '@storybook/addon-ends-with-js/preset.js',
        '@storybook/addon-postcss/dist/index.js',
        '../local-addon/register.js',
        '../../',
      ].map(sanitizeAddonName);

      expect(addonNames).toEqual([
        '@storybook/preset-create-react-app',
        'storybook-addon-deprecated',
        'storybook-addon-ends-with-js',
        '@storybook/addon-knobs',
        '@storybook/addon-ends-with-js',
        '@storybook/addon-postcss',
        'CUSTOM:local-addon',
        'CUSTOM:..',
      ]);
    });

    it('Windows paths', () => {
      // @ts-expect-error the property is read only but we can change it for testing purposes
      path.sep = '\\';
      const cwdMockPath = `C:\\Users\\username\\storybook-app`;
      cwdSpy = vi.spyOn(process, `cwd`).mockReturnValueOnce(cwdMockPath);

      expect(sanitizeAddonName(`${cwdMockPath}\\local-addon\\themes.js`)).toEqual(
        'CUSTOM:local-addon'
      );
    });

    it('Linux paths', () => {
      // @ts-expect-error the property is read only but we can change it for testing purposes
      path.sep = '/';
      const cwdMockPath = `/Users/username/storybook-app`;
      cwdSpy = vi.spyOn(process, `cwd`).mockReturnValue(cwdMockPath);

      expect(sanitizeAddonName(`${cwdMockPath}/local-addon/themes.js`)).toEqual(
        'CUSTOM:local-addon'
      );
    });

    describe('normalizes path-like addon definitions', () => {
      it('node_modules and package-manager cache or pnp like paths', () => {
        const snippedAddonNames = [
          '$SNIP/node_modules/@storybook/addon-docs',
          '$SNIP\\node_modules\\@storybook\\addon-docs',
          '$SNIP/node_modules/.pnpm/@storybook+addon-a11y@10.0.8_storybook@10.0.8_@testing-library+dom@10.4.0_prettier@3.7._4a81ac32f3a0cc0e4b95fdb0fa907a4f/node_modules/@storybook/addon-a11y',
          '$SNIP\\node_modules\\.pnpm\\@storybook+addon-onboarding_2f3ab626f8b157d8b10cc93b0c4f7171\\node_modules\\@storybook\\addon-onboarding',
          '$SNIP/common/temp/node_modules/.pnpm/@storybook+addon-essentials@8.5.8_storybook@8.5.8/node_modules/@storybook/addon-essentials',
          '$SNIP/.yarn/__virtual__/@storybook-addon-jest-virtual-ceb31c55cc/0/cache/@storybook-addon-jest-npm-9.1.12-adf55af7e8-904699d820.zip/node_modules/@storybook/addon-jest',
          '$SNIP\\.yarn\\__virtual__\\@storybook-addon-actions-virtual-ecf55a46d7\\4\\Users\\Foo\\AppData\\Local\\Yarn\\Berry\\cache\\@storybook-addon-actions-npm-8.6.7-0b3fcdd2b2-10.zip\\node_modules\\@storybook\\addon-actions',
          '$SNIP/.yarn/cache/@storybook-addon-webpack5-compiler-babel-npm-4.0.0-7fea55bdc6-abe15a1cd3.zip/node_modules/@storybook/addon-webpack5-compiler-babel',
        ].map(sanitizeAddonName);

        expect(snippedAddonNames).toEqual([
          '@storybook/addon-docs',
          '@storybook/addon-docs',
          '@storybook/addon-a11y',
          '@storybook/addon-onboarding',
          '@storybook/addon-essentials',
          '@storybook/addon-jest',
          '@storybook/addon-actions',
          '@storybook/addon-webpack5-compiler-babel',
        ]);

        const filePathAddonNames = [
          '/tmp/yarn_node_modules/7/1fb08592505aa9425e2d6d3ffdc05d84087e575a/yarn_install_node_modules/js/packages/config-storybook/node_modules/@storybook/addon-links/dist/cjs/index.js',
          '/node_modules/@chromatic-com/storybook',
          '../../../@storybook/addon-links',
          '/C:/Users/foo/OneDrive%20-%20BAR%20BAZ/Desktop/project/node_modules/@storybook/addon-coverage',
          'C:\\Users\\Foo\\AppData\\Local\\Yarn\\Berry\\cache\\@storybook-addon-measure-npm-7.6.21-61d2a610cb-10.zip\\node_modules\\@storybook\\addon-measure',
          '/home/foo/project/node_modules/.pnpm/@storybook+addon-docs@10.0.2_@types+react@19.2.2_esbuild@0.25.10_rollup@4.31.0_storyboo_7cb8a1f4d4ca81d0abdb0f0cfacb0423/node_modules/@storybook/addon-docs',
          '/home/foo/.yarn/berry/cache/@storybook-addon-interactions-npm-7.6.1-9e0ac1ff40-10.zip/node_modules/@storybook/addon-interactions',
          '/Users/foo/project/node_modules/@storybook/addon-links/dist/cjs/index.js',
        ].map(sanitizeAddonName);

        expect(filePathAddonNames).toEqual([
          '@storybook/addon-links',
          '@chromatic-com/storybook',
          '@storybook/addon-links',
          '@storybook/addon-coverage',
          '@storybook/addon-measure',
          '@storybook/addon-docs',
          '@storybook/addon-interactions',
          '@storybook/addon-links',
        ]);
      });

      it('custom, local, or non-node_modules paths', () => {
        const addonNames = [
          'file://$SNIP/.storybook/redesign-addon',
          '$SNIP/addons/airtracker',
          '$SNIP/preset/index',
          '$SNIP/src',
          '../../../tools/storybook/src/plugins/storybook-translations',
          './html-addon',
          '..',
          'file:///D:/foo/templates/.storybook/addons/some-addon',
        ].map(sanitizeAddonName);

        expect(addonNames).toEqual([
          'CUSTOM:redesign-addon',
          'CUSTOM:airtracker',
          'CUSTOM:preset',
          'CUSTOM:src',
          'CUSTOM:storybook-translations',
          'CUSTOM:html-addon',
          'CUSTOM:..',
          'CUSTOM:some-addon',
        ]);
      });
    });
  });

  describe('computeStorybookMetadata', () => {
    describe('pnp paths', () => {
      it('should parse pnp paths for known frameworks', async () => {
        const unixResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: '/Users/foo/storybook/.yarn/__virtual__/@storybook-react-vite-virtual-769c990b9/0/cache/@storybook-react-vite-npm-7.1.0-alpha.38-512b-a23.zip/node_modules/@storybook/react-vite',
              options: {
                strictMode: false,
              },
            },
          },
        });

        expect(unixResult.framework).toEqual({
          name: '@storybook/react-vite',
          options: { strictMode: false },
        });

        const windowsResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: 'C:\\Users\\foo\\storybook\\.yarn\\__virtual__\\@storybook-react-vite-virtual-769c990b9\\0\\cache\\@storybook-react-vite-npm-7.1.0-alpha.38-512b-a23.zip\\node_modules\\@storybook\\react-vite',
              options: {
                strictMode: false,
              },
            },
          },
        });

        expect(windowsResult.framework).toEqual({
          name: '@storybook/react-vite',
          options: { strictMode: false },
        });
      });

      it('should parse pnp paths for unknown frameworks', async () => {
        vi.mocked(getStorybookInfo).mockImplementation(async () => ({
          ...defaultInfo,
          frameworkPackage:
            '/Users/foo/my-project/.yarn/__virtual__/@storybook-react-vite-virtual-769c990b9/0/cache/@storybook-react-rust-npm-7.1.0-alpha.38-512b-a23.zip/node_modules/storybook-react-rust' as any,
        }));

        const unixResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: '/Users/foo/my-project/.yarn/__virtual__/@storybook-react-vite-virtual-769c990b9/0/cache/@storybook-react-rust-npm-7.1.0-alpha.38-512b-a23.zip/node_modules/storybook-react-rust',
            },
          },
        });

        expect(unixResult.framework).toEqual({
          name: 'storybook-react-rust',
        });

        const windowsResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: 'C:\\Users\\foo\\my-project\\.yarn\\__virtual__\\@storybook-react-vite-virtual-769c990b9\\0\\cache\\@storybook-react-rust-npm-7.1.0-alpha.38-512b-a23.zip\\node_modules\\storybook-react-rust',
            },
          },
        });

        expect(windowsResult.framework).toEqual({
          name: 'storybook-react-rust',
        });
      });

      it('should sanitize pnp paths for local frameworks', async () => {
        // @ts-expect-error the property is read only but we can change it for testing purposes
        path.sep = '/';
        cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue('/Users/foo/my-projects');

        vi.mocked(getStorybookInfo).mockImplementation(async () => ({
          ...defaultInfo,
          frameworkPackage: '/Users/foo/my-projects/.storybook/some-local-framework' as any,
        }));

        const unixResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: '/Users/foo/my-projects/.storybook/some-local-framework',
            },
          },
        });

        expect(unixResult.framework).toEqual({
          name: '$SNIP/.storybook/some-local-framework',
        });
      });

      it('should sanitize pnp paths for local frameworks on Windows', async () => {
        // @ts-expect-error the property is read only but we can change it for testing purposes
        path.sep = '\\';
        cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue('C:\\Users\\foo\\my-project');

        vi.mocked(getStorybookInfo).mockImplementation(async () => ({
          ...defaultInfo,
          frameworkPackage: 'C:\\Users\\foo\\my-project\\.storybook\\some-local-framework' as any,
        }));

        const windowsResult = await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: {
              name: 'C:\\Users\\foo\\my-project\\.storybook\\some-local-framework',
            },
          },
        });

        expect(windowsResult.framework).toEqual({
          name: '$SNIP\\.storybook\\some-local-framework',
        });
      });
    });

    it('should separate storybook packages and addons', async () => {
      const result = await computeStorybookMetadata({
        packageJson: {
          ...packageJsonMock,
          devDependencies: {
            '@storybook/react': 'x.y.z',
            '@storybook/addon-essentials': 'x.x.x',
            '@storybook/addon-knobs': 'x.x.y',
            'storybook-addon-deprecated': 'x.x.z',
          },
        } as PackageJson,
        configDir: '.storybook',
        packageJsonPath,
        mainConfig: {
          ...mainJsMock,
          addons: [
            '@storybook/addon-essentials',
            'storybook-addon-deprecated/register',
            '@storybook/addon-knobs/preset',
          ],
        },
      });

      expect(result.addons).toMatchInlineSnapshot(`
        {
          "@storybook/addon-essentials": {
            "options": undefined,
            "version": "x.x.x",
          },
          "@storybook/addon-knobs": {
            "options": undefined,
            "version": "x.x.x",
          },
          "storybook-addon-deprecated": {
            "options": undefined,
            "version": "x.x.x",
          },
        }
      `);
      expect(result.storybookPackages).toMatchInlineSnapshot(`
        {
          "@storybook/react": {
            "version": "x.x.x",
          },
        }
      `);
    });

    it('should report the same fields for a project with a main config', async () => {
      vi.mocked(isCI).mockImplementation(() => false);
      vi.mocked(globalSettings).mockResolvedValue({
        value: { userSince: 1717334400000 },
      } as Settings);

      const result = await computeStorybookMetadata({
        packageJson: packageJsonMock,
        configDir: '.storybook',
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(result).toMatchInlineSnapshot(
        {
          generatedAt: expect.any(Number),
          storybookVersion: expect.any(String),
        },
        `
        {
          "addons": {},
          "applicationFileCount": 10,
          "builder": "@storybook/builder-vite",
          "framework": {
            "name": "@storybook/react-vite",
            "options": {},
          },
          "generatedAt": Any<Number>,
          "hasCustomBabel": false,
          "hasCustomVite": false,
          "hasCustomWebpack": false,
          "hasModuleFederation": false,
          "hasRouterPackage": false,
          "hasStaticDirs": false,
          "hasStorybookEslint": false,
          "hasTurbopack": undefined,
          "knownPackages": {
            "dataFetchingPackages": {
              "axios": ">=1.0.0",
            },
            "i18nPackages": {
              "i18next": "22.0.0",
            },
            "rendererPackages": {
              "react": "x.x.x",
              "react-dom": "x.x.x",
            },
            "routerPackages": {
              "react-router-dom": "^6.0.0",
            },
            "stateManagementPackages": {
              "redux": "4.0.0",
            },
            "stylingPackages": {
              "tailwindcss": "3.0.0",
            },
            "testPackages": {
              "jest": "x.x.x",
            },
            "uiLibraryPackages": {
              "@mui/material": "5.0.0",
            },
          },
          "language": "javascript",
          "monorepo": "Nx",
          "packageJsonType": "unknown",
          "packageManager": {
            "agent": "yarn@berry",
            "nodeLinker": "node_modules",
            "type": "yarn",
            "version": "3.1.1",
          },
          "portableStoriesFileCount": 5,
          "refCount": 0,
          "renderer": "@storybook/react",
          "storybookPackages": {},
          "storybookVersion": Any<String>,
          "storybookVersionSpecifier": "",
          "userSince": 1717334400000,
        }
      `
      );
    });

    it('should not list an addon as a storybook package when it resolves to another package name', async () => {
      vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
        name: name === 'aliased-addon' ? 'storybook-addon-real' : name,
        version: 'x.x.x',
      }));

      const result = await computeStorybookMetadata({
        packageJson: {
          ...packageJsonMock,
          devDependencies: {
            '@storybook/react': 'x.y.z',
            'aliased-addon': 'npm:storybook-addon-real@x.y.z',
            'storybook-addon-real': 'x.y.z',
          },
        } as PackageJson,
        configDir: '.storybook',
        packageJsonPath,
        mainConfig: {
          ...mainJsMock,
          addons: ['aliased-addon'],
        },
      });

      expect(result.addons).toHaveProperty('storybook-addon-real');
      expect(Object.keys(result.storybookPackages ?? {})).toEqual(['@storybook/react']);
    });

    it('should not load the storybook info twice at the same time', async () => {
      let running = 0;
      let maxRunning = 0;
      vi.mocked(getStorybookInfo).mockImplementation(async () => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return defaultInfo;
      });

      await computeStorybookMetadata({
        packageJson: packageJsonMock,
        configDir: '.storybook',
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(getStorybookInfo).toHaveBeenCalledTimes(2);
      expect(maxRunning).toBe(1);
    });

    it('should return user specified features', async () => {
      const features = {};

      const result = await computeStorybookMetadata({
        packageJson: packageJsonMock,
        packageJsonPath,
        configDir: '.storybook',
        mainConfig: {
          ...mainJsMock,
          features,
        },
      });

      expect(result.features).toEqual(features);
    });

    it('should infer builder and renderer from framework package.json', async () => {
      expect(
        await computeStorybookMetadata({
          packageJson: packageJsonMock,
          packageJsonPath,
          configDir: '.storybook',
          mainConfig: {
            ...mainJsMock,
            framework: '@storybook/react-vite',
          },
        })
      ).toMatchObject({
        framework: { name: '@storybook/react-vite' },
        renderer: '@storybook/react',
        builder: '@storybook/builder-vite',
      });
    });

    it('should return the number of refs', async () => {
      const res = await computeStorybookMetadata({
        packageJson: packageJsonMock,
        packageJsonPath,
        configDir: '.storybook',
        mainConfig: {
          ...mainJsMock,
          refs: {
            a: { title: '', url: '' },
            b: { title: '', url: '' },
          },
        },
      });
      expect(res.refCount).toEqual(2);
    });

    it('only reports addon options for addon-essentials', async () => {
      const res = await computeStorybookMetadata({
        packageJson: packageJsonMock,
        packageJsonPath,
        configDir: '.storybook',
        mainConfig: {
          ...mainJsMock,
          addons: [
            {
              name: '@storybook/addon-essentials',
              options: { controls: false },
            },
            { name: 'addon-foo', options: { foo: 'bar' } },
          ],
        },
      });
      expect(res.addons).toMatchInlineSnapshot(`
        {
          "@storybook/addon-essentials": {
            "options": {
              "controls": false,
            },
            "version": "x.x.x",
          },
          "addon-foo": {
            "options": undefined,
            "version": "x.x.x",
          },
        }
      `);
    });

    it.each(Object.entries(metaFrameworks))(
      'should detect the supported metaframework: %s',
      async (metaFramework, name) => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: {
              [metaFramework]: 'x.x.x',
            },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.metaFramework).toEqual({
          name,
          packageName: metaFramework,
          version: 'x.x.x',
        });
      }
    );

    describe('hasTurbopack', () => {
      it('should be true when a next script passes --turbopack', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { next: 'x.x.x' },
            scripts: { dev: 'next dev --turbopack' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasTurbopack).toBe(true);
      });

      it('should be false when a next script passes --webpack', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { next: 'x.x.x' },
            scripts: { build: 'next build --webpack' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasTurbopack).toBe(false);
      });

      it('should be undefined when a next script has no bundler flag', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { next: 'x.x.x' },
            scripts: { dev: 'next dev' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasTurbopack).toBeUndefined();
      });

      it('should be undefined when the project has no next script at all', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            scripts: { build: 'vite build' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasTurbopack).toBeUndefined();
      });
    });

    describe('hasModuleFederation', () => {
      it('should be true when a @module-federation/* package is a dependency', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { '@module-federation/enhanced': 'x.x.x' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasModuleFederation).toBe(true);
      });

      it('should be true when @originjs/vite-plugin-federation is a devDependency', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            devDependencies: { '@originjs/vite-plugin-federation': 'x.x.x' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasModuleFederation).toBe(true);
      });

      it('should be false when no Module Federation package is present', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { react: 'x.x.x' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasModuleFederation).toBe(false);
      });
    });

    describe('rendererPackages', () => {
      it('resolves the runtime packages mapped to the detected renderer', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.knownPackages?.rendererPackages).toEqual({
          react: 'x.x.x',
          'react-dom': 'x.x.x',
        });
      });

      it('ignores declared dependencies of other frameworks', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { vue: 'x.x.x', svelte: 'x.x.x' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.knownPackages?.rendererPackages).toEqual({
          react: 'x.x.x',
          'react-dom': 'x.x.x',
        });
      });

      it('resolves angular runtime and build packages for the angular renderer', async () => {
        vi.mocked(getStorybookInfo).mockImplementation(async () => ({
          ...defaultInfo,
          renderer: SupportedRenderer.ANGULAR,
          rendererPackage: '@storybook/angular',
        }));
        vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
          name,
          version: name === '@angular/core' ? '17.3.0' : 'x.x.x',
        }));

        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.knownPackages?.rendererPackages).toEqual({
          '@angular/core': '17.3.0',
          '@angular-devkit/build-angular': 'x.x.x',
        });
      });

      it('reports no rendererPackages for renderers without runtime packages', async () => {
        vi.mocked(getStorybookInfo).mockImplementation(async () => ({
          ...defaultInfo,
          renderer: SupportedRenderer.HTML,
          rendererPackage: '@storybook/html',
        }));

        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.knownPackages?.rendererPackages).toBeUndefined();
      });

      it("reports 'unknown' for a runtime package that can't be resolved", async () => {
        vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
          name,
          version: null,
        }));

        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.knownPackages?.rendererPackages).toEqual({
          react: 'unknown',
          'react-dom': 'unknown',
        });
      });
    });

    describe('custom bundler config', () => {
      it('should detect viteFinal as hasCustomVite', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: {
            ...mainJsMock,
            viteFinal: (config: any) => config,
          } as any,
        });
        expect(res.hasCustomVite).toBe(true);
      });

      it('should not report hasCustomVite without viteFinal', async () => {
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasCustomVite).toBe(false);
      });

      it('should report hasCustomWebpack for a next project customizing webpack in next.config', async () => {
        vi.mocked(getHasNextCustomWebpack).mockReturnValue(true);
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: {
            ...packageJsonMock,
            dependencies: { next: 'x.x.x' },
          } as PackageJson,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasCustomWebpack).toBe(true);
      });

      it('should not consult next.config for projects without next', async () => {
        vi.mocked(getHasNextCustomWebpack).mockReturnValue(true);
        const res = await computeStorybookMetadata({
          configDir: '.storybook',
          packageJson: packageJsonMock,
          packageJsonPath,
          mainConfig: mainJsMock,
        });
        expect(res.hasCustomWebpack).toBe(false);
        expect(getHasNextCustomWebpack).not.toHaveBeenCalled();
      });
    });

    it('should detect userSince info', async () => {
      vi.mocked(isCI).mockImplementation(() => false);
      vi.mocked(globalSettings).mockResolvedValue({
        value: {
          userSince: 1717334400000,
        },
      } as Settings);

      const res = await computeStorybookMetadata({
        configDir: '.storybook',
        packageJson: packageJsonMock,
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(globalSettings).toHaveBeenCalled();

      expect(res.userSince).toEqual(1717334400000);
    });

    it('should not detect userSince info in CI when agent is not detected', async () => {
      vi.mocked(isCI).mockImplementation(() => true);
      vi.mocked(globalSettings).mockResolvedValue({} as Settings);

      const res = await computeStorybookMetadata({
        configDir: '.storybook',
        packageJson: packageJsonMock,
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(globalSettings).not.toHaveBeenCalled();
      expect(res.userSince).not.toBeDefined();
    });

    it('should detect userSince info in CI when agent is detected', async () => {
      vi.mocked(isCI).mockImplementation(() => true);
      vi.mocked(detectAgent).mockReturnValue({ name: 'claude' });
      vi.mocked(globalSettings).mockResolvedValue({
        value: {
          userSince: 1717334400000,
        },
      } as Settings);

      const res = await computeStorybookMetadata({
        configDir: '.storybook',
        packageJson: packageJsonMock,
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(globalSettings).toHaveBeenCalled();
      expect(res.userSince).toEqual(1717334400000);
    });

    it('should include knownPackages in metadata', async () => {
      const res = await computeStorybookMetadata({
        configDir: '.storybook',
        packageJson: {
          ...packageJsonMock,
          dependencies: {
            jest: '29.0.0',
            '@percy/cli': '^1.0.0',
            'react-router-dom': '^6.0.0',
            tailwindcss: '3.0.0',
            redux: '4.0.0',
            axios: '>=1.0.0',
            '@mui/material': '5.0.0',
            i18next: '22.0.0',
          },
        } as PackageJson,
        packageJsonPath,
        mainConfig: mainJsMock,
      });

      expect(res.knownPackages).toMatchInlineSnapshot(`
        {
          "dataFetchingPackages": {
            "axios": ">=1.0.0",
          },
          "i18nPackages": {
            "i18next": "22.0.0",
          },
          "rendererPackages": {
            "react": "x.x.x",
            "react-dom": "x.x.x",
          },
          "routerPackages": {
            "react-router-dom": "^6.0.0",
          },
          "stateManagementPackages": {
            "redux": "4.0.0",
          },
          "stylingPackages": {
            "tailwindcss": "3.0.0",
          },
          "testPackages": {
            "jest": "x.x.x",
          },
          "uiLibraryPackages": {
            "@mui/material": "5.0.0",
          },
          "vrtPackages": {
            "@percy/cli": "1.0.0",
          },
        }
      `);
    });
  });

  describe('before the dependencies are installed', () => {
    const configDir = '/project/.storybook';
    const frameworkInfo = {
      framework: { name: '@storybook/sveltekit', options: {} },
      renderer: '@storybook/svelte',
      builder: '@storybook/builder-vite',
    };

    beforeEach(() => {
      // What Node throws when it evaluates the import of the framework that is not installed
      vi.mocked(loadMainConfig).mockRejectedValue(
        Object.assign(new Error("Cannot find package '@storybook/sveltekit'"), {
          code: 'ERR_MODULE_NOT_FOUND',
        })
      );
      vi.mocked(getFrameworkInfoFromSource).mockResolvedValue(frameworkInfo);
    });

    it('reports the framework, renderer and builder from the main config source', async () => {
      const metadata = await getStorybookMetadata(configDir);

      expect(getFrameworkInfoFromSource).toHaveBeenCalledWith(configDir);
      expect(metadata).toMatchObject(frameworkInfo);
    });
  });
});
