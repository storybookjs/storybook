import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cp, mkdir, rm } from 'node:fs/promises';

const { managerBuild, previewBuild, previewGetConfig } = vi.hoisted(() => ({
  managerBuild: vi.fn(),
  previewBuild: vi.fn(),
  previewGetConfig: vi.fn(),
}));

vi.mock('node:fs/promises', { spy: true });

vi.mock('storybook/internal/node-logger', () => ({
  logger: { step: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), trace: vi.fn() },
}));

vi.mock('storybook/internal/common', async (importOriginal) => ({
  ...(await importOriginal<typeof import('storybook/internal/common')>()),
  loadMainConfig: vi.fn(async () => ({ framework: undefined })),
  loadAllPresets: vi.fn(async () => ({
    apply: vi.fn(async (name: string) =>
      name === 'core' ? { disableProjectJson: true } : name === 'build' ? {} : undefined
    ),
  })),
  logConfig: vi.fn(),
  resolveAddonName: vi.fn(),
}));

vi.mock('storybook/internal/telemetry', () => ({
  telemetry: vi.fn(),
  getPrecedingUpgrade: vi.fn(),
}));

vi.mock('../shared/open-service/server.ts', () => ({
  getRegisteredServices: () => [],
  writeOpenServiceStaticFiles: vi.fn(),
}));
vi.mock('../shared/utils/module.ts', () => ({ resolvePackageDir: () => '/storybook' }));
vi.mock('./utils/apply-services-preset-once.ts', () => ({
  applyServicesPresetOnce: vi.fn(async () => {}),
}));
vi.mock('./utils/get-builders.ts', () => ({
  getBuilders: vi.fn(async () => [
    { build: previewBuild, getConfig: previewGetConfig },
    { build: managerBuild },
  ]),
}));
vi.mock('./utils/index-json.ts', () => ({ writeIndexJson: vi.fn(async () => {}) }));

import { buildStaticStandalone } from './build-static.ts';

const options = {
  configDir: '.storybook',
  outputDir: 'storybook-static',
  test: true,
} as Parameters<typeof buildStaticStandalone>[0];

describe('buildStaticStandalone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('STORYBOOK_CLI', '');
    vi.stubGlobal('FEATURES', undefined);
    vi.mocked(rm).mockResolvedValue(undefined);
    vi.mocked(mkdir).mockResolvedValue(undefined);
    vi.mocked(cp).mockResolvedValue(undefined);
    previewBuild.mockResolvedValue({ toJson: () => ({}) });
    managerBuild.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds the preview while the manager is still building', async () => {
    const manager = Promise.withResolvers<void>();
    managerBuild.mockReturnValue(manager.promise);

    const build = buildStaticStandalone({ ...options });

    await vi.waitFor(() => expect(previewBuild).toHaveBeenCalled());
    expect(managerBuild).toHaveBeenCalled();

    manager.resolve();
    await expect(build).resolves.toBeUndefined();
  });

  it('fails when the manager build fails', async () => {
    const error = new Error('manager failed');
    managerBuild.mockRejectedValue(error);

    await expect(buildStaticStandalone({ ...options })).rejects.toBe(error);
  });

  it('fails with the preview error while the manager is still building', async () => {
    managerBuild.mockReturnValue(new Promise(() => {}));
    const error = new Error('preview failed');
    previewBuild.mockRejectedValue(error);

    await expect(buildStaticStandalone({ ...options })).rejects.toBe(error);
  });

  it('logs the debug config before the manager build can fail', async () => {
    managerBuild.mockRejectedValue(new Error('manager failed'));
    previewGetConfig.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)));

    await expect(buildStaticStandalone({ ...options, debugWebpack: true })).rejects.toThrow(
      'manager failed'
    );
    expect(previewGetConfig.mock.invocationCallOrder[0]).toBeLessThan(
      managerBuild.mock.invocationCallOrder[0]
    );
  });

  it('does not build the manager for a preview-only build', async () => {
    await buildStaticStandalone({ ...options, previewOnly: true });

    expect(managerBuild).not.toHaveBeenCalled();
    expect(previewBuild).toHaveBeenCalled();
  });
});
