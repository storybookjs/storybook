import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { stripVTControlCharacters } from 'node:util';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  JsPackageManagerFactory,
  PackageManagerName,
  effects,
  invalidateProjectRootCache,
  versions,
} from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';

// eslint-disable-next-line depend/ban-dependencies
import { execa, execaCommandSync } from 'execa';
import { join, relative } from 'pathe';

import { runAutomigrations } from './automigrate/multi-project.ts';
import { runMultiProjectDoctor } from './doctor/index.ts';
import { upgrade } from './upgrade.ts';
import { type CollectProjectsSuccessResult, getProjects } from './util.ts';

vi.mock('execa');
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('storybook/internal/telemetry');
vi.mock('./automigrate/multi-project.ts', { spy: true });
vi.mock('./doctor/index.ts', { spy: true });
vi.mock('./util.ts', { spy: true });

let root: string;

const files = () =>
  Object.fromEntries(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [relative(root, path), readFileSync(path, 'utf8')])
  );

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'storybook-upgrade-dry-run-'));
  mkdirSync(join(root, '.storybook'));
  writeFileSync(join(root, '.storybook/main.js'), 'export default {};\n');
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify(
      {
        name: 'app',
        private: true,
        workspaces: ['packages/*'],
        devDependencies: { storybook: '10.3.0', '@storybook/react-vite': '10.3.0' },
      },
      null,
      2
    )}\n`
  );
  writeFileSync(
    join(root, 'skills-lock.json'),
    JSON.stringify({ version: 1, skills: { storybook: { source: 'storybookjs/skills' } } })
  );
  vi.stubEnv('STORYBOOK_PROJECT_ROOT', root);
  invalidateProjectRootCache();

  vi.mocked(execa).mockResolvedValue({ stdout: '' } as never);
  vi.mocked(execaCommandSync).mockReturnValue({ stdout: '10.0.0' } as never);
  for (const method of ['info', 'step', 'log', 'warn', 'debug'] as const) {
    vi.mocked(logger[method]).mockImplementation(() => {});
  }
  vi.mocked(prompt.taskLog).mockReturnValue({
    message: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  } as unknown as ReturnType<typeof prompt.taskLog>);

  const packageManager = JsPackageManagerFactory.getPackageManager(
    { force: PackageManagerName.PNPM, ignoreCache: true },
    root
  );
  // The monorepo check searches up from the working directory of the process.
  vi.spyOn(packageManager, 'isStorybookInMonorepo').mockReturnValue(true);
  const project = {
    configDir: join(root, '.storybook'),
    mainConfigPath: join(root, '.storybook/main.js'),
    mainConfig: {},
    beforeVersion: '10.3.0',
    currentCLIVersion: versions.storybook,
    isCanary: false,
    isCLIOutdated: false,
    isCLIPrerelease: false,
    isCLIExactLatest: true,
    isCLIExactPrerelease: false,
    autoblockerCheckResults: null,
    packageManager,
  } as unknown as CollectProjectsSuccessResult;
  vi.mocked(getProjects).mockResolvedValue({
    allProjects: [project],
    selectedProjects: [project],
    unreadConfigDirs: [],
  });
  vi.mocked(runAutomigrations).mockResolvedValue({
    automigrationResults: {},
    detectedAutomigrations: [],
  });

  effects.setDryRun(true);
});

afterEach(() => {
  effects.setDryRun(false);
  vi.unstubAllEnvs();
  invalidateProjectRootCache();
  rmSync(root, { recursive: true, force: true });
});

const versionChanges = [
  'update package.json',
  expect.stringMatching(/^↳ devDependencies\.storybook: 10\.3\.0 → \^?\d+\.\d+\.\d+/),
  expect.stringMatching(/^↳ devDependencies\.@storybook\/react-vite: 10\.3\.0 → \^?\d+\.\d+\.\d+/),
];
const doctor = 'run pnpm exec storybook doctor to verify the upgrade went well';
const projectRecord = expect.stringMatching(
  /^record \d+\.\d+\.\d+\S* as the project version in \.storybook\/storybook\.lock$/
);

const dryRunUpgrade = async () => {
  const before = files();

  await upgrade({ skipCheck: true, yes: true, force: false, disableTelemetry: true });

  const commands = [
    ...vi.mocked(execa).mock.calls.map((call) => call.slice(0, 2).flat().join(' ')),
    ...vi.mocked(execaCommandSync).mock.calls.map(([line]) => String(line)),
  ];
  expect(
    commands.filter((command) => /\b(install|add|dedupe|remove|set|dlx)\b/.test(command))
  ).toEqual([]);
  expect(runMultiProjectDoctor).not.toHaveBeenCalled();
  expect(files()).toEqual(before);

  return effects.describeDryRunChanges().map((line) => stripVTControlCharacters(line));
};

it('changes the project only through effects, and lists every change a run would make', async () => {
  vi.stubEnv('CI', 'false');

  expect(await dryRunUpgrade()).toEqual([
    ...versionChanges,
    'record 10.3.0 as the project version in .storybook/storybook.lock',
    'run pnpm install --no-frozen-lockfile',
    'run pnpm dedupe',
    expect.stringMatching(/^run pnpm dlx skills@latest add storybookjs\/skills#v/),
    doctor,
    projectRecord,
  ]);
});

it('leaves the skills out of the list in CI, where a run skips them', async () => {
  vi.stubEnv('CI', 'true');

  expect(await dryRunUpgrade()).toEqual([
    ...versionChanges,
    'record 10.3.0 as the project version in .storybook/storybook.lock',
    'run pnpm install --no-frozen-lockfile',
    'run pnpm dedupe',
    doctor,
    projectRecord,
  ]);
});
