import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger, prompt } from 'storybook/internal/node-logger';
import { MinimumReleaseAgeHandledError } from 'storybook/internal/server-errors';

import { executeCommand } from '../utils/command.ts';
import { JsPackageManager } from './JsPackageManager.ts';
import { BUNProxy } from './BUNProxy.ts';
import { STORYBOOK_PACKAGE_PATTERNS, STORYBOOK_PACKAGE_NAMES } from './util.ts';

vi.mock('storybook/internal/node-logger', () => ({
  prompt: {
    executeTaskWithSpinner: vi.fn(),
    getPreferredStdio: vi.fn(() => 'inherit'),
    select: vi.fn(),
  },
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock(import('../utils/command.ts'), { spy: true });

const mockedExecuteCommand = vi.mocked(executeCommand);

describe('BUN Proxy', () => {
  let bunProxy: BUNProxy;

  beforeEach(() => {
    vi.useRealTimers();
    bunProxy = new BUNProxy();
    JsPackageManager.clearLatestVersionCache();
    vi.clearAllMocks();
  });

  it('type should be bun', () => {
    expect(bunProxy.type).toEqual('bun');
  });

  describe('getRegistryURL', () => {
    it('uses npm 12-compatible workspace flags', async () => {
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValueOnce({
        stdout: 'https://registry.npmjs.org/',
      } as Awaited<ReturnType<typeof executeCommand>>);

      await expect(bunProxy.getRegistryURL()).resolves.toBe('https://registry.npmjs.org/');

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'npm',
          args: ['config', 'get', 'registry', '--workspaces=false', '--include-workspace-root'],
        })
      );
    });
  });

  describe('installDependencies', () => {
    it('should run `bun install`', async () => {
      vi.mocked(prompt.executeTaskWithSpinner).mockImplementationOnce(async (fn: any) => {
        await Promise.resolve(fn());
      });
      const executeCommandSpy = mockedExecuteCommand.mockResolvedValue({ stdout: '' } as any);

      await bunProxy.installDependencies();

      expect(executeCommandSpy).toHaveBeenCalledWith(
        expect.objectContaining({ command: 'bun', args: ['install'] })
      );
    });

    it('should rethrow minimum-release-age install errors as handled errors', async () => {
      vi.mocked(prompt.executeTaskWithSpinner).mockImplementationOnce(async (fn: any) => {
        await Promise.resolve(fn());
      });
      const originalError = new Error(
        'error: @storybook/react@10.4.0-alpha.17 blocked by minimum-release-age'
      );
      mockedExecuteCommand.mockRejectedValueOnce(originalError);

      const error = await bunProxy.installDependencies().then(
        () => null,
        (caughtError) => caughtError
      );

      expect(error).toBeInstanceOf(MinimumReleaseAgeHandledError);
      expect(error).toMatchObject({ cause: originalError });
      expect(error?.message).toContain('minimumReleaseAge');
      expect(error?.message).toContain('minimumReleaseAgeExcludes');
    });
  });

  describe('precheckStorybookPackageInstall', () => {
    it('updates minimumReleaseAgeExcludes in non-interactive mode when bun would block Storybook', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
      vi.spyOn(bunProxy as any, 'readBunfig').mockReturnValue('minimumReleaseAge = 3600\n');
      const updateSpy = vi
        .spyOn(bunProxy as any, 'updateMinimumReleaseAgeExcludes')
        .mockImplementation(() => undefined);
      mockedExecuteCommand.mockResolvedValueOnce({
        stdout: JSON.stringify({
          '10.4.0-alpha.17': '2025-01-09T23:30:00.000Z',
          '10.3.9': '2025-01-09T20:00:00.000Z',
        }),
      } as any);

      await bunProxy.precheckStorybookPackageInstall({
        storybookVersion: '10.4.0-alpha.17',
        nonInteractive: true,
        installContext: 'create',
      });

      expect(updateSpy).toHaveBeenCalled();
      expect(vi.mocked(logger.info)).toHaveBeenCalledWith(
        expect.stringContaining('minimumReleaseAgeExcludes')
      );
    });

    it('lets the user update minimumReleaseAgeExcludes interactively', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
      vi.spyOn(bunProxy as any, 'readBunfig').mockReturnValue('minimumReleaseAge = 3600\n');
      const updateSpy = vi
        .spyOn(bunProxy as any, 'updateMinimumReleaseAgeExcludes')
        .mockImplementation(() => undefined);
      mockedExecuteCommand.mockResolvedValueOnce({
        stdout: JSON.stringify({
          '10.4.0-alpha.17': '2025-01-09T23:30:00.000Z',
          '10.3.9': '2025-01-09T20:00:00.000Z',
        }),
      } as any);
      vi.mocked(prompt.select).mockResolvedValueOnce('exclude');

      await bunProxy.precheckStorybookPackageInstall({
        storybookVersion: '10.4.0-alpha.17',
        nonInteractive: false,
        installContext: 'create',
      });

      expect(updateSpy).toHaveBeenCalled();
    });

    it('throws rerun guidance when the user chooses rerun', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
      vi.spyOn(bunProxy as any, 'readBunfig').mockReturnValue('minimumReleaseAge = 3600\n');
      mockedExecuteCommand.mockResolvedValueOnce({
        stdout: JSON.stringify({
          '10.4.0-alpha.17': '2025-01-09T23:30:00.000Z',
          '10.3.9': '2025-01-09T20:00:00.000Z',
        }),
      } as any);
      vi.mocked(prompt.select).mockResolvedValueOnce('rerun');

      const error = await bunProxy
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
      expect(error?.message).toContain('npx storybook@10.3.9 upgrade');
    });

    it('skips the precheck when Storybook packages are already excluded', async () => {
      vi.spyOn(bunProxy as any, 'readBunfig').mockReturnValue(
        [
          '[install]',
          'minimumReleaseAge = 3600',
          `minimumReleaseAgeExcludes = ${JSON.stringify(STORYBOOK_PACKAGE_NAMES)}`,
          '',
        ].join('\n')
      );
      const updateSpy = vi.spyOn(bunProxy as any, 'updateMinimumReleaseAgeExcludes');

      await expect(
        bunProxy.precheckStorybookPackageInstall({
          storybookVersion: '10.4.0-alpha.17',
          nonInteractive: false,
          installContext: 'upgrade',
        })
      ).resolves.toBeUndefined();

      expect(mockedExecuteCommand).not.toHaveBeenCalled();
      expect(vi.mocked(prompt.select)).not.toHaveBeenCalled();
      expect(vi.mocked(logger.warn)).not.toHaveBeenCalled();
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it('does not count a glob pattern as an exclusion, because Bun matches exact names', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
      vi.spyOn(bunProxy as any, 'readBunfig').mockReturnValue(
        `minimumReleaseAge = 3600\nminimumReleaseAgeExcludes = ${JSON.stringify(STORYBOOK_PACKAGE_PATTERNS)}\n`
      );
      const updateSpy = vi
        .spyOn(bunProxy as any, 'updateMinimumReleaseAgeExcludes')
        .mockImplementation(() => undefined);
      mockedExecuteCommand.mockResolvedValueOnce({
        stdout: JSON.stringify({ '10.4.0-alpha.17': '2025-01-09T23:30:00.000Z' }),
      } as any);

      await bunProxy.precheckStorybookPackageInstall({
        storybookVersion: '10.4.0-alpha.17',
        nonInteractive: true,
        installContext: 'upgrade',
      });

      expect(updateSpy).toHaveBeenCalled();
    });
  });

  describe('updateMinimumReleaseAgeExcludes', () => {
    it('adds minimumReleaseAgeExcludes inside the install section', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'storybook-bun-proxy-'));
      const bunfigPath = join(tempDir, 'bunfig.toml');

      writeFileSync(join(tempDir, 'package.json'), '{}\n');
      const tempBunProxy = new BUNProxy({ cwd: tempDir });
      writeFileSync(
        bunfigPath,
        ['[install]', 'minimumReleaseAge = 900000', '[test]', 'coverageThreshold = 0.9', ''].join(
          '\n'
        )
      );

      try {
        (tempBunProxy as any).updateMinimumReleaseAgeExcludes();

        expect(readFileSync(bunfigPath, 'utf-8')).toBe(
          [
            '[install]',
            'minimumReleaseAge = 900000',
            'minimumReleaseAgeExcludes = [',
            ...STORYBOOK_PACKAGE_NAMES.map((name) => `  "${name}",`),
            ']',
            '[test]',
            'coverageThreshold = 0.9',
            '',
          ].join('\n')
        );
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('keeps the entries that are already listed, in either quote style', () => {
      const tempDir = mkdtempSync(join(tmpdir(), 'storybook-bun-proxy-'));
      const bunfigPath = join(tempDir, 'bunfig.toml');

      writeFileSync(join(tempDir, 'package.json'), '{}\n');
      const tempBunProxy = new BUNProxy({ cwd: tempDir });
      writeFileSync(
        bunfigPath,
        [
          '[install]',
          'minimumReleaseAge = 900000',
          `minimumReleaseAgeExcludes = ['internal-package', "@storybook/*"]`,
          '',
        ].join('\n')
      );

      try {
        (tempBunProxy as any).updateMinimumReleaseAgeExcludes();

        expect(readFileSync(bunfigPath, 'utf-8')).toBe(
          [
            '[install]',
            'minimumReleaseAge = 900000',
            'minimumReleaseAgeExcludes = [',
            '  "internal-package",',
            '  "@storybook/*",',
            ...STORYBOOK_PACKAGE_NAMES.map((name) => `  "${name}",`),
            ']',
            '',
          ].join('\n')
        );
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe('findInstallations', () => {
    it('finds a package that only another package depends on', async () => {
      mockedExecuteCommand.mockResolvedValue({
        stdout: JSON.stringify({
          dependencies: {
            'qa-wrapper': {
              version: '1.0.0',
              dependencies: { '@storybook/test-runner': { version: '0.24.0' } },
            },
          },
        }),
      } as any);

      const installations = await bunProxy.findInstallations(['@storybook/test-runner']);

      expect(installations?.dependencies).toEqual({
        '@storybook/test-runner': [{ version: '0.24.0', location: '' }],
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

      const installations = await bunProxy.findInstallations(['supports-color']);

      expect(installations?.dependencies).toEqual({
        'supports-color': [
          { version: '9.4.0', location: '' },
          { version: '7.2.0', location: '' },
        ],
      });
    });
  });

  describe('findInstallations', () => {
    it('keeps the deep listing when npm exits non-zero but still prints the tree (e.g. an invalid peer)', async () => {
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

      const installations = await bunProxy.findInstallations(['@storybook/*', 'storybook']);

      expect(mockedExecuteCommand).toHaveBeenCalledTimes(1);
      expect(mockedExecuteCommand).toHaveBeenCalledWith(
        expect.objectContaining({ args: ['ls', '--json', '--depth=99'], reject: false })
      );
      expect(installations?.duplicatedDependencies).toEqual({
        storybook: ['11.0.0-beta.2', '10.6.7'],
      });
    });

    describe('in an isolated Bun workspace, where npm only sees the .bun store', () => {
      beforeEach(() => {
        mockedExecuteCommand.mockResolvedValue({
          exitCode: 1,
          failed: true,
          stdout: JSON.stringify({
            name: 'workspace',
            dependencies: {
              '.bun': {
                extraneous: true,
                dependencies: {
                  storybook: { version: '10.6.10' },
                  '@storybook/react-vite': { version: '10.6.10' },
                },
              },
            },
          }),
        } as any);
      });

      it('reports the installations as unknown', async () => {
        expect(await bunProxy.findInstallations(['@storybook/*', 'storybook'])).toBeUndefined();
      });
    });
  });

  describe('getPublishedPeerDependencies', () => {
    const readPeers = () =>
      bunProxy.getPublishedPeerDependencies('@storybook/react-native', '11.0.0-next.0');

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
});
