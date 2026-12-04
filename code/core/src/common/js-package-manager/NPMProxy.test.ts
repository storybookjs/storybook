import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'pathe';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { prompt } from 'storybook/internal/node-logger';
import { MinimumReleaseAgeHandledError } from 'storybook/internal/server-errors';

import { executeCommand } from '../utils/command.ts';
import * as effects from '../utils/effects.ts';
import { JsPackageManager } from './JsPackageManager.ts';
import { NPMProxy } from './NPMProxy.ts';

vi.mock('storybook/internal/node-logger', () => ({
  prompt: {
    executeTaskWithSpinner: vi.fn(),
    getPreferredStdio: vi.fn(() => 'inherit'),
  },
  logger: {
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
  CLI_COLORS: { dryRunChange: (text: string) => text },
}));

vi.mock(import('../utils/command.ts'), { spy: true });

const mockedExecuteCommand = vi.mocked(executeCommand);

describe('NPM Proxy', () => {
  let npmProxy: NPMProxy;

  beforeEach(() => {
    vi.useRealTimers();
    npmProxy = new NPMProxy();
    JsPackageManager.clearLatestVersionCache();
    vi.spyOn(npmProxy, 'writePackageJson').mockImplementation(vi.fn());
  });

  it('type should be npm', () => {
    expect(npmProxy.type).toEqual('npm');
  });

  describe('installDependencies', () => {
    it('installs from the workspace root only for a declared workspace package', async () => {
      const workspaceRoot = await mkdtemp(join(process.cwd(), '.npm-workspace-'));
      const workspacePackage = join(workspaceRoot, 'packages', 'app');
      const ignoredPackage = join(workspaceRoot, 'packages', 'ignored');
      const otherPackage = join(workspaceRoot, 'examples', 'app');

      try {
        await mkdir(workspacePackage, { recursive: true });
        await mkdir(ignoredPackage, { recursive: true });
        await mkdir(otherPackage, { recursive: true });
        await writeFile(
          join(workspaceRoot, 'package.json'),
          JSON.stringify({ workspaces: ['packages/*', '!packages/ignored'] })
        );
        await writeFile(
          join(workspacePackage, 'package.json'),
          JSON.stringify({ name: 'workspace' })
        );
        await writeFile(join(ignoredPackage, 'package.json'), JSON.stringify({ name: 'ignored' }));
        await writeFile(join(otherPackage, 'package.json'), JSON.stringify({ name: 'other' }));

        vi.mocked(prompt.executeTaskWithSpinner).mockImplementation(async (fn: any) => {
          await Promise.resolve(fn());
        });
        mockedExecuteCommand.mockResolvedValue({ stdout: '' } as any);

        await new NPMProxy({ cwd: workspacePackage }).installDependencies({ force: true });
        expect(mockedExecuteCommand).toHaveBeenLastCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['install', '--force'],
            cwd: workspaceRoot,
          })
        );

        await new NPMProxy({ cwd: otherPackage }).installDependencies({ force: true });
        expect(mockedExecuteCommand).toHaveBeenLastCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['install', '--force'],
            cwd: otherPackage,
          })
        );

        await new NPMProxy({ cwd: ignoredPackage }).installDependencies({ force: true });
        expect(mockedExecuteCommand).toHaveBeenLastCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['install', '--force'],
            cwd: ignoredPackage,
          })
        );
      } finally {
        await rm(workspaceRoot, { recursive: true, force: true });
      }
    });

    describe('npm6', () => {
      it('should run `npm install`', async () => {
        // sort of un-mock part of the function so executeCommand (also mocked) is called
        vi.mocked(prompt.executeTaskWithSpinner).mockImplementationOnce(async (fn: any) => {
          await Promise.resolve(fn());
        });
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '6.0.0',
        } as any);

        await npmProxy.installDependencies();

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({ command: 'npm', args: ['install'] })
        );
      });
    });
    describe('npm7', () => {
      it('should run `npm install`', async () => {
        // sort of un-mock part of the function so executeCommand (also mocked) is called
        vi.mocked(prompt.executeTaskWithSpinner).mockImplementationOnce(async (fn: any) => {
          await Promise.resolve(fn());
        });
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '7.1.0',
        } as any);

        await npmProxy.installDependencies();

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({ command: 'npm', args: ['install'] })
        );
      });

      it('should rethrow minimum-release-age install errors as handled errors', async () => {
        vi.mocked(prompt.executeTaskWithSpinner).mockImplementationOnce(async (fn: any) => {
          await Promise.resolve(fn());
        });
        const originalError = new Error(
          [
            'npm error code ETARGET',
            'npm error notarget No matching version found for @storybook/react-vite@10.4.0-alpha.17 with a date before 02/05/2026, 13:32:18.',
            "npm error notarget In most cases you or one of your dependencies are requesting a package version that doesn't exist.",
          ].join('\n')
        );
        mockedExecuteCommand.mockRejectedValueOnce(originalError);

        const error = await npmProxy.installDependencies().then(
          () => null,
          (caughtError) => caughtError
        );

        expect(error).toBeInstanceOf(MinimumReleaseAgeHandledError);
        expect(error).toMatchObject({ cause: originalError });
        expect(error?.message).toContain('min-release-age');
        expect(error?.message).toContain('@storybook/react-vite@10.4.0-alpha.17');
      });
    });
  });

  describe('precheckStorybookPackageInstall', () => {
    it('throws a handled error with rerun instructions when npm min-release-age blocks the requested version', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
      mockedExecuteCommand.mockResolvedValueOnce({ stdout: '1' } as any).mockResolvedValueOnce({
        stdout: JSON.stringify({
          '10.4.0-alpha.17': '2025-01-09T23:30:00.000Z',
          '10.3.9': '2025-01-08T20:00:00.000Z',
        }),
      } as any);

      const error = await npmProxy
        .precheckStorybookPackageInstall({
          storybookVersion: '10.4.0-alpha.17',
          nonInteractive: false,
          installContext: 'upgrade',
        })
        .then(
          () => null,
          (caughtError) => caughtError
        );

      expect(error).toBeInstanceOf(MinimumReleaseAgeHandledError);
      expect(error).toBeTruthy();
      expect(error?.message).toContain('npx storybook@10.3.9 upgrade');
      expect(error?.message).toContain('min-release-age');
    });
  });

  describe('runScript', () => {
    describe('npm6', () => {
      it('should execute script `npm exec -- compodoc -e json -d .`', () => {
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '6.0.0',
        } as any);

        npmProxy.runPackageCommand({
          args: ['compodoc', '-e', 'json', '-d', '.'],
        });

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            command: 'npx',
            args: ['compodoc', '-e', 'json', '-d', '.'],
          })
        );
      });
    });
    describe('npm7', () => {
      it('should execute script `npm run compodoc -- -e json -d .`', () => {
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '7.1.0',
        } as any);

        npmProxy.runPackageCommand({
          args: ['compodoc', '-e', 'json', '-d', '.'],
        });

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            command: 'npx',
            args: ['compodoc', '-e', 'json', '-d', '.'],
          })
        );
      });
    });

    describe('useRemotePkg (npx)', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockResolvedValue({ stdout: '' } as never);
      });

      it('confirms the npx download prompt and keeps the caller env', () => {
        const args = ['some-package@1.2.3', 'run', '--flag'];

        npmProxy.runPackageCommand({ args, useRemotePkg: true, env: { SOME_VAR: '1' } });

        expect(mockedExecuteCommand).toHaveBeenLastCalledWith({
          command: 'npx',
          args,
          env: { npm_config_yes: 'true', SOME_VAR: '1' },
        });
      });
    });
  });

  describe('addDependencies', () => {
    describe('npm6', () => {
      it('with devDep it should run `npm install -D storybook`', async () => {
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '6.0.0',
        } as any);

        await npmProxy.addDependencies({ type: 'devDependencies' }, ['storybook']);

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['install', '-D', 'storybook'],
          })
        );
      });
    });
    describe('npm7', () => {
      it('with devDep it should run `npm install -D storybook`', async () => {
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '7.0.0',
        } as any);

        await npmProxy.addDependencies({ type: 'devDependencies' }, ['storybook']);

        expect(executeCommandSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['install', '-D', 'storybook'],
          })
        );
      });
    });
  });

  describe('in a dry run', () => {
    let dir: string;

    beforeEach(async () => {
      effects.setDryRun(true);
      dir = await mkdtemp(join(tmpdir(), 'sb-npm-dry-run-'));
    });

    afterEach(async () => {
      effects.setDryRun(false);
      await rm(dir, { recursive: true, force: true });
    });

    it('stages a package.json change, and lists the versions it sets', async () => {
      vi.mocked(npmProxy.writePackageJson).mockRestore();
      const packageJsonPath = join(dir, 'package.json');
      const content = `${JSON.stringify({ devDependencies: { storybook: '10.0.0' } }, null, 2)}\n`;
      await writeFile(packageJsonPath, content);

      await npmProxy.addDependencies(
        {
          type: 'devDependencies',
          skipInstall: true,
          packageJsonInfo: JsPackageManager.getPackageJsonInfo(packageJsonPath),
        },
        ['storybook@^11.0.0']
      );

      expect(await readFile(packageJsonPath, 'utf8')).toBe(content);
      expect(effects.describeDryRunChanges()).toEqual([
        expect.stringMatching(/^update .*package\.json$/),
        '↳ devDependencies.storybook: 10.0.0 → ^11.0.0',
      ]);
    });
  });

  describe('removeDependencies', () => {
    describe('skipInstall', () => {
      it('should only change package.json without running install', async () => {
        const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
          stdout: '7.0.0',
        } as any);

        vi.spyOn(npmProxy, 'packageJsonPaths', 'get').mockImplementation(() => ['package.json']);

        const writePackageSpy = vi.spyOn(npmProxy, 'writePackageJson').mockImplementation(vi.fn());
        vi.spyOn(JsPackageManager, 'getPackageJson').mockImplementation((args) => {
          return {
            dependencies: {},
            devDependencies: {
              '@storybook/manager-webpack5': 'x.x.x',
              '@storybook/react': 'x.x.x',
            },
          };
        });

        await npmProxy.removeDependencies(['@storybook/manager-webpack5']);

        expect(writePackageSpy).toHaveBeenCalledWith(
          {
            dependencies: {},
            devDependencies: {
              '@storybook/react': 'x.x.x',
            },
          },
          expect.any(String)
        );
        expect(executeCommandSpy).not.toHaveBeenCalled();
      });
    });
  });

  describe('findInstallations', () => {
    it('parses stdout JSON and ignores npm warnings written to stderr', async () => {
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
        stdout: JSON.stringify({
          dependencies: {
            '@storybook/react': { version: '1.2.3' },
          },
        }),
        // npm routinely emits peer-dependency / deprecation warnings on stderr
        stderr: 'npm warn ERESOLVE overriding peer dependency\nnpm warn deprecated foo@1.0.0',
      } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*']);

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['ls', '--json', '--depth=99'],
          env: { FORCE_COLOR: 'false' },
          stdio: ['pipe', 'pipe', 'ignore'],
        })
      );
      expect(installations).toMatchObject({
        dependencies: {
          '@storybook/react': [{ version: '1.2.3' }],
        },
      });
    });

    it('finds installations nested beneath non-matching nodes (e.g. npm workspace members)', async () => {
      mockedExecuteCommand.mockResolvedValue({
        stdout: JSON.stringify({
          dependencies: {
            // a workspace root lists each workspace package as an entry of its
            // own; gate packages live beneath them, not at the top level
            '@acme/components': {
              version: '1.0.0',
              dependencies: {
                '@storybook/sveltekit': { version: '10.0.0' },
              },
            },
          },
        }),
      } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*']);

      expect(installations).toMatchObject({
        dependencies: {
          '@storybook/sveltekit': [{ version: '10.0.0' }],
        },
      });
    });

    it('keeps the deep listing when npm exits non-zero but still prints the tree (e.g. an invalid peer)', async () => {
      mockedExecuteCommand.mockReset();
      mockedExecuteCommand.mockResolvedValueOnce({
        exitCode: 1,
        failed: true,
        stdout: JSON.stringify({
          error: { code: 'ELSPROBLEMS' },
          dependencies: {
            storybook: { version: '11.0.0-beta.2' },
            '@storybook/addon-docs': {
              version: '11.0.0-beta.2',
              dependencies: { storybook: { version: '10.6.7', invalid: true } },
            },
          },
        }),
      } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*', 'storybook']);

      expect(mockedExecuteCommand).toHaveBeenCalledTimes(1);
      expect(mockedExecuteCommand).toHaveBeenCalledWith(
        expect.objectContaining({ args: ['ls', '--json', '--depth=99'], reject: false })
      );
      expect(installations?.duplicatedDependencies).toEqual({
        storybook: ['11.0.0-beta.2', '10.6.7'],
      });
    });

    it('lists the version the project depends on before the versions its dependencies bring in', async () => {
      mockedExecuteCommand.mockResolvedValue({
        stdout: JSON.stringify({
          dependencies: {
            chalk: {
              version: '4.1.2',
              dependencies: { 'supports-color': { version: '7.2.0' } },
            },
            'supports-color': { version: '9.4.0' },
          },
        }),
      } as any);

      const installations = await npmProxy.findInstallations(['supports-color']);

      expect(installations?.dependencies).toEqual({
        'supports-color': [
          { version: '9.4.0', location: '' },
          { version: '7.2.0', location: '' },
        ],
      });
    });

    it('retries with --depth=0 when the deep listing is cut off at the output limit', async () => {
      mockedExecuteCommand.mockReset();
      mockedExecuteCommand
        .mockResolvedValueOnce({
          failed: true,
          isMaxBuffer: true,
          stdout: '{"dependencies":{"@storybook/react":{"version":"1.2',
        } as any)
        .mockResolvedValueOnce({
          stdout: JSON.stringify({ dependencies: { '@storybook/react': { version: '1.2.3' } } }),
        } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*']);

      expect(mockedExecuteCommand).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ args: ['ls', '--json', '--depth=0'] })
      );
      expect(installations).toMatchObject({
        dependencies: { '@storybook/react': [{ version: '1.2.3' }] },
      });
    });

    it('returns undefined and never treats stderr as the dependency source when stdout is empty', async () => {
      mockedExecuteCommand.mockReset();
      // Valid-looking JSON on stderr must never be parsed as the result.
      const stderrJson = JSON.stringify({
        dependencies: { '@storybook/react': { version: '9.9.9' } },
      });
      mockedExecuteCommand.mockResolvedValue({ stdout: undefined, stderr: stderrJson } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*']);

      expect(installations).toBeUndefined();
    });
  });

  describe('getPublishedPeerDependencies', () => {
    const readPeers = () =>
      npmProxy.getPublishedPeerDependencies('@storybook/react-native', '11.0.0-next.0');

    describe('when the version has peer dependencies', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockResolvedValue({ stdout: '{"storybook":"^10.5.4"}' } as any);
      });

      it('reads them through the package manager', async () => {
        await expect(readPeers()).resolves.toEqual({ storybook: '^10.5.4' });
        expect(mockedExecuteCommand).toHaveBeenCalledWith(
          expect.objectContaining({
            command: 'npm',
            args: ['info', '@storybook/react-native@11.0.0-next.0', 'peerDependencies', '--json'],
          })
        );
      });
    });

    describe('when npm 12 wraps the peer dependencies in an array', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockResolvedValue({
          stdout: '[\n  {\n    "storybook": "^10.5.4"\n  }\n]\n',
        } as any);
      });

      it('reads them from the wrapped object', async () => {
        await expect(readPeers()).resolves.toEqual({ storybook: '^10.5.4' });
      });
    });

    describe('when the version has no peer dependencies', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockResolvedValue({ stdout: '' } as any);
      });

      it('returns an empty object', async () => {
        await expect(readPeers()).resolves.toEqual({});
      });
    });

    describe('when the lookup fails', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockRejectedValue(new Error('401 Unauthorized'));
      });

      it('returns null', async () => {
        await expect(readPeers()).resolves.toBeNull();
      });
    });
  });

  describe('latestVersion', () => {
    it('without constraint it returns the latest version', async () => {
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({ stdout: '5.3.19' } as any);

      const version = await npmProxy.latestVersion('storybook');

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['info', 'storybook', 'version'],
        })
      );
      expect(version).toEqual('5.3.19');
    });

    it('with constraint it returns the latest version satisfying the constraint', async () => {
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
        stdout: '["4.25.3","5.3.19","6.0.0-beta.23"]',
      } as any);

      const version = await npmProxy.latestVersion('storybook', '5.X');

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['info', 'storybook', 'versions', '--json'],
        })
      );
      expect(version).toEqual('5.3.19');
    });

    it('with constraint it throws an error if command output is not a valid JSON', async () => {
      mockedExecuteCommand.mockResolvedValue({ stdout: 'NOT A JSON' } as any);

      await expect(npmProxy.latestVersion('storybook', '5.X')).resolves.toBe(null);
    });
  });

  describe('getVersion', () => {
    it('with a Storybook package listed in versions.json it returns the version', async () => {
      const storybookAngularVersion = (await import('../versions.ts')).default[
        '@storybook/angular'
      ];
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({ stdout: '5.3.19' } as any);

      const version = await npmProxy.getVersion('@storybook/angular');

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['info', '@storybook/angular', 'version'],
        })
      );
      expect(version).toEqual(`^${storybookAngularVersion}`);
    });

    it('with a Storybook package not listed in versions.json it returns the latest version', async () => {
      const packageVersion = '5.3.19';
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({
        stdout: `${packageVersion}`,
      } as any);

      const version = await npmProxy.getVersion('@storybook/react-native');

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['info', '@storybook/react-native', 'version'],
        })
      );
      expect(version).toEqual(`^${packageVersion}`);
    });
  });

  describe('addPackageResolutions', () => {
    it('adds resolutions to package.json and account for existing resolutions', async () => {
      const writePackageSpy = vi.spyOn(npmProxy, 'writePackageJson').mockImplementation(vi.fn());

      vi.spyOn(JsPackageManager, 'getPackageJson').mockImplementation(() => ({
        dependencies: {},
        devDependencies: {},
        overrides: {
          bar: 'x.x.x',
        },
      }));

      const versions = {
        foo: 'x.x.x',
      };
      npmProxy.addPackageResolutions(versions);

      expect(writePackageSpy).toHaveBeenCalledWith(
        {
          dependencies: {},
          devDependencies: {},
          overrides: {
            ...versions,
            bar: 'x.x.x',
          },
        },
        expect.any(String)
      );
    });
  });

  describe('mapDependencies', () => {
    it('should display duplicated dependencies based on npm output', async () => {
      // npm ls --depth 10 --json
      mockedExecuteCommand.mockResolvedValue({
        stdout: `
        {
          "dependencies": {
            "unrelated-and-should-be-filtered": {
              "version": "1.0.0"
            },
            "@storybook/package": {
              "version": "7.0.0-beta.11",
              "resolved": "https://registry.npmjs.org/@storybook/package/-/core-7.0.0-beta.11.tgz",
              "overridden": false,
              "dependencies": {}
            },
            "@storybook/jest": {
              "version": "0.0.11-next.1",
              "resolved": "https://registry.npmjs.org/@storybook/jest/-/jest-0.0.11-next.1.tgz",
              "overridden": false,
              "dependencies": {
                "@storybook/package": {
                  "version": "7.0.0-alpha.21"
                }
              }
            },
            "@storybook/testing-library": {
              "version": "0.0.14-next.1",
              "resolved": "https://registry.npmjs.org/@storybook/testing-library/-/testing-library-0.0.14-next.1.tgz",
              "overridden": false,
              "dependencies": {
                "@storybook/package": {
                  "version": "5.4.2-alpha.0"
                }
              }
            }
          }
        }      
      `,
      } as any);

      const installations = await npmProxy.findInstallations(['@storybook/*']);

      expect(installations).toMatchInlineSnapshot(`
        {
          "dedupeCommand": "npm dedupe",
          "dependencies": {
            "@storybook/jest": [
              {
                "location": "",
                "version": "0.0.11-next.1",
              },
            ],
            "@storybook/package": [
              {
                "location": "",
                "version": "7.0.0-beta.11",
              },
              {
                "location": "",
                "version": "7.0.0-alpha.21",
              },
              {
                "location": "",
                "version": "5.4.2-alpha.0",
              },
            ],
            "@storybook/testing-library": [
              {
                "location": "",
                "version": "0.0.14-next.1",
              },
            ],
          },
          "duplicatedDependencies": {
            "@storybook/package": [
              "7.0.0-beta.11",
              "7.0.0-alpha.21",
              "5.4.2-alpha.0",
            ],
          },
          "infoCommand": "npm ls",
        }
      `);
    });
  });
});
