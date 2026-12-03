import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import { effects, getProjectRoot, isCI } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import {
  ExecaCommandFailedError,
  PackageInstallFailedError,
} from 'storybook/internal/server-errors';
import { detectAgent, isTelemetryModuleEnabled } from 'storybook/internal/telemetry';
import { SupportedBuilder, SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import { vol } from 'memfs';

import { addStorybookAgentInstructions } from './agentInstructions.ts';
import {
  PLUGIN_ONLY_SKILLS,
  hasStorybookSkills,
  installSkills,
  refreshAgentInstructions,
  skipsSkillsInCI,
  supportsSkills,
  supportsAiSetup,
} from './installSkills.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('./agentInstructions.ts', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock(import('storybook/internal/common'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getProjectRoot: vi.fn(),
    isCI: vi.fn(),
    versions: { ...actual.versions, storybook: '10.6.0' },
  };
});

const PROJECT_ROOT = '/test/project';
const LOCK_PATH = join(PROJECT_ROOT, 'skills-lock.json');

beforeEach(async () => {
  const memfs = await vi.importActual<typeof import('memfs')>('memfs');
  vi.mocked(readFile).mockImplementation(memfs.fs.promises.readFile as unknown as typeof readFile);
  vol.reset();
  vi.mocked(getProjectRoot).mockReturnValue(PROJECT_ROOT);
  vi.mocked(isCI).mockReturnValue(false);
  vi.mocked(detectAgent).mockReturnValue(undefined);
  vi.mocked(addStorybookAgentInstructions).mockResolvedValue([
    { file: 'AGENTS.md', change: 'added' },
  ]);
});

describe('skipsSkillsInCI', () => {
  it.each([
    [false, undefined, false],
    [true, undefined, true],
    [true, { name: 'claude' }, false],
    [false, { name: 'claude' }, false],
  ])('with CI %s and agent %o, returns %s', (ci, agent, expected) => {
    vi.mocked(isCI).mockReturnValue(ci);
    vi.mocked(detectAgent).mockReturnValue(agent);

    expect(skipsSkillsInCI()).toBe(expected);
  });
});

describe('supportsSkills', () => {
  it.each([
    [SupportedRenderer.REACT, SupportedFramework.REACT_VITE, true],
    [SupportedRenderer.REACT, SupportedFramework.NEXTJS, true],
    [SupportedRenderer.REACT, null, false],
    [SupportedRenderer.VUE3, SupportedFramework.VUE3_VITE, true],
    [SupportedRenderer.ANGULAR, SupportedFramework.ANGULAR_VITE, true],
    [SupportedRenderer.VUE3, SupportedFramework.NUXT, false],
    [SupportedRenderer.ANGULAR, SupportedFramework.ANGULAR, false],
    [SupportedRenderer.SVELTE, SupportedFramework.SVELTE_VITE, true],
    [SupportedRenderer.SVELTE, SupportedFramework.SVELTEKIT, true],
    [SupportedRenderer.WEB_COMPONENTS, SupportedFramework.WEB_COMPONENTS_VITE, true],
    [SupportedRenderer.SOLID, SupportedFramework.SOLID, true],
    [SupportedRenderer.ASTRO, SupportedFramework.ASTRO, true],
    [SupportedRenderer.HTML, SupportedFramework.HTML_VITE, false],
    [undefined, undefined, false],
  ])('%s (%s) is %s', (renderer, framework, expected) => {
    expect(supportsSkills(renderer, framework)).toBe(expected);
  });
});

describe('supportsAiSetup', () => {
  it.each([
    [SupportedRenderer.REACT, SupportedBuilder.VITE, SupportedFramework.REACT_VITE, true],
    [SupportedRenderer.VUE3, SupportedBuilder.VITE, SupportedFramework.VUE3_VITE, true],
    [SupportedRenderer.ANGULAR, SupportedBuilder.VITE, SupportedFramework.ANGULAR_VITE, true],
    [SupportedRenderer.REACT, SupportedBuilder.WEBPACK5, SupportedFramework.NEXTJS, false],
    [
      SupportedRenderer.REACT,
      SupportedBuilder.VITE,
      SupportedFramework.REACT_NATIVE_WEB_VITE,
      false,
    ],
    [SupportedRenderer.SVELTE, SupportedBuilder.VITE, SupportedFramework.SVELTE_VITE, false],
  ])('%s on %s (%s) is %s', (renderer, builder, framework, expected) => {
    expect(supportsAiSetup(renderer, builder, framework)).toBe(expected);
  });
});

describe('hasStorybookSkills', () => {
  const lock = (skills: Record<string, { source: string }>) =>
    vol.fromNestedJSON({ [LOCK_PATH]: JSON.stringify({ version: 1, skills }) });

  it('is true when the lock file has a skill from the Storybook skills repository', async () => {
    lock({
      'find-skills': { source: 'vercel-labs/skills' },
      stories: { source: 'storybookjs/skills' },
    });

    expect(await hasStorybookSkills()).toBe(true);
  });

  it('is true when the skills were installed through a git URL', async () => {
    lock({ stories: { source: 'git@github.com:StorybookJS/skills.git' } });

    expect(await hasStorybookSkills()).toBe(true);
  });

  it('is false when the lock file only has skills from other repositories', async () => {
    lock({
      'find-skills': { source: 'vercel-labs/skills' },
      stories: { source: 'storybookjs/skills-fork' },
    });

    expect(await hasStorybookSkills()).toBe(false);
  });

  it('is false after the skills were removed', async () => {
    lock({});

    expect(await hasStorybookSkills()).toBe(false);
  });

  it('is false without a lock file', async () => {
    expect(await hasStorybookSkills()).toBe(false);
  });

  it('is false when the lock file is unreadable', async () => {
    vol.fromNestedJSON({ [LOCK_PATH]: 'not json' });

    expect(await hasStorybookSkills()).toBe(false);
  });
});

describe('installSkills', () => {
  let packageManager: JsPackageManager;

  beforeEach(() => {
    packageManager = {
      runPackageCommand: vi.fn().mockResolvedValue(undefined),
      getRemoteRunCommand: vi.fn((args: string[]) => `npx ${args.join(' ')}`),
    } as Partial<JsPackageManager> as JsPackageManager;

    vi.mocked(isTelemetryModuleEnabled).mockReturnValue(true);
    vi.mocked(logger.log).mockImplementation(() => {});
    vi.mocked(logger.warn).mockImplementation(() => {});
    vi.mocked(logger.debug).mockImplementation(() => {});
  });

  it('records the skills CLI instead of running it, in a dry run', async () => {
    effects.setDryRun(true);
    onTestFinished(() => effects.setDryRun(false));

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: false,
      sawEveryStorybook: true,
    });

    expect(packageManager.runPackageCommand).not.toHaveBeenCalled();
    expect(effects.describeDryRunChanges().map((line) => stripVTControlCharacters(line))).toEqual([
      'run npx skills@latest add storybookjs/skills#v10.6.0 --yes --agent claude-code universal --copy --skill component-docs write-stories test-stories ui-review storybook-setup storybook-upgrade',
    ]);
  });

  it('installs from the tag of the running Storybook version', async () => {
    const result = await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(packageManager.runPackageCommand).toHaveBeenCalledWith({
      args: [
        'skills@latest',
        'add',
        'storybookjs/skills#v10.6.0',
        '--yes',
        '--agent',
        'claude-code',
        'universal',
        '--copy',
        '--skill',
        'component-docs',
        'write-stories',
        'test-stories',
        'ui-review',
        'storybook-setup',
        'storybook-upgrade',
      ],
      useRemotePkg: true,
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
      env: {},
      timeout: 120_000,
    });
    expect(result).toEqual({ result: 'installed', source: 'ai-feature' });
  });

  it('installs every skill of the plugin except the plugin-only ones', async () => {
    await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    // `skills add` skips a name the repository does not have, so a renamed or a new skill would
    // stay out of projects without an error.
    const { args } = vi.mocked(packageManager.runPackageCommand).mock.calls[0][0];
    const pluginSkills = readdirSync(
      join(import.meta.dirname, '../../../lib/claude-plugin/skills'),
      {
        withFileTypes: true,
      }
    )
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect([...args.slice(args.indexOf('--skill') + 1), ...PLUGIN_ONLY_SKILLS].sort()).toEqual(
      pluginSkills.sort()
    );
  });

  it('disables Vercel telemetry when Storybook telemetry is disabled', async () => {
    vi.mocked(isTelemetryModuleEnabled).mockReturnValue(false);

    await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(vi.mocked(packageManager.runPackageCommand).mock.calls[0][0].env).toEqual({
      DISABLE_TELEMETRY: '1',
    });
  });

  it('prints the literal command and how to remove the skills', async () => {
    await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining(
        'npx skills@latest add storybookjs/skills#v10.6.0 --yes --agent claude-code universal --copy --skill component-docs write-stories test-stories ui-review storybook-setup storybook-upgrade'
      )
    );
    expect(logger.log).toHaveBeenCalledWith(
      'If you want to remove the Storybook skills, run "npx skills@latest remove"'
    );
  });

  it('leaves the test step out of the section when no main config lists addon-vitest', async () => {
    await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: false,
      sawEveryStorybook: true,
    });

    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'install', {
      testSupported: false,
      sawEveryStorybook: true,
    });
  });

  it('adds the section that tells agents when to use the skills', async () => {
    await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'install', {
      testSupported: true,
      sawEveryStorybook: true,
    });
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Added a Storybook section to AGENTS.md')
    );
  });

  it('only updates the section between the markers on a refresh', async () => {
    vi.mocked(addStorybookAgentInstructions).mockResolvedValue([
      { file: 'AGENTS.md', change: 'updated' },
      { file: 'CLAUDE.md', change: 'updated' },
      { file: '.claude/CLAUDE.md', change: 'updated' },
    ]);

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'update', {
      testSupported: true,
      sawEveryStorybook: true,
    });
    expect(logger.log).toHaveBeenCalledWith(
      'Updated the Storybook section in AGENTS.md, CLAUDE.md, and .claude/CLAUDE.md.'
    );
  });

  it('warns about an update, not an addition, when a refresh cannot write the section', async () => {
    vi.mocked(addStorybookAgentInstructions).mockRejectedValue(new Error('EACCES'));

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(logger.warn).toHaveBeenCalledWith(
      'Could not update the Storybook section for agents in AGENTS.md.'
    );
  });

  it('says nothing about the section when a refresh changes nothing', async () => {
    vi.mocked(addStorybookAgentInstructions).mockResolvedValue([]);

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(logger.log).not.toHaveBeenCalledWith(expect.stringContaining('Storybook section'));
  });

  it('replaces the skills of an 11.0 prerelease on a refresh', async () => {
    vol.fromNestedJSON({
      [LOCK_PATH]: JSON.stringify({
        version: 1,
        skills: {
          stories: { source: 'storybookjs/skills' },
          'ui-workflow': { source: 'storybookjs/skills' },
          'storybook-init': { source: 'storybookjs/skills' },
        },
      }),
    });

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(vi.mocked(packageManager.runPackageCommand).mock.calls[1][0]).toMatchObject({
      args: ['skills@latest', 'remove', 'stories', 'ui-workflow', 'storybook-init', '--yes'],
      cwd: PROJECT_ROOT,
    });
    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'install', {
      testSupported: true,
      sawEveryStorybook: true,
    });
  });

  it('removes the storybook-init skill on a refresh, and only updates the section', async () => {
    vol.fromNestedJSON({
      [LOCK_PATH]: JSON.stringify({
        version: 1,
        skills: {
          'storybook-init': { source: 'storybookjs/skills' },
          'storybook-setup': { source: 'storybookjs/skills' },
          'storybook-upgrade': { source: 'storybookjs/skills' },
        },
      }),
    });

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(vi.mocked(packageManager.runPackageCommand).mock.calls[1][0]).toMatchObject({
      args: ['skills@latest', 'remove', 'storybook-init', '--yes'],
    });
    expect(logger.log).toHaveBeenCalledWith(
      'Removed the Storybook skills that a project no longer gets: storybook-init.'
    );
    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'update', {
      testSupported: true,
      sawEveryStorybook: true,
    });
  });

  it('does not add the section back when a refresh replaces the ui-workflow skill', async () => {
    vol.fromNestedJSON({
      [LOCK_PATH]: JSON.stringify({
        version: 1,
        skills: { 'ui-workflow': { source: 'storybookjs/skills' } },
      }),
    });

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(vi.mocked(packageManager.runPackageCommand).mock.calls[1][0]).toMatchObject({
      args: ['skills@latest', 'remove', 'ui-workflow', '--yes'],
    });
    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'update', {
      testSupported: true,
      sawEveryStorybook: true,
    });
  });

  it('keeps the installed skills when removing the stories skill fails', async () => {
    vol.fromNestedJSON({
      [LOCK_PATH]: JSON.stringify({
        version: 1,
        skills: { stories: { source: 'storybookjs/skills' } },
      }),
    });
    vi.mocked(packageManager.runPackageCommand)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new Error('remove failed'));

    const result = await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(result).toEqual({ result: 'installed', source: 'refresh' });
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not remove the replaced Storybook skills stories. Remove them with: npx skills@latest remove stories --yes'
    );
    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'install', {
      testSupported: true,
      sawEveryStorybook: true,
    });
  });

  it('does not remove a stories skill from another repository', async () => {
    vol.fromNestedJSON({
      [LOCK_PATH]: JSON.stringify({ version: 1, skills: { stories: { source: 'acme/skills' } } }),
    });

    await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(packageManager.runPackageCommand).toHaveBeenCalledTimes(1);
  });

  it('still installs when AGENTS.md cannot be written', async () => {
    vi.mocked(addStorybookAgentInstructions).mockRejectedValue(new Error('EACCES'));

    const result = await installSkills({
      packageManager,
      source: 'ai-feature',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(result).toEqual({ result: 'installed', source: 'ai-feature' });
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not add the Storybook section for agents to AGENTS.md.'
    );
  });

  it('spawns nothing under CI', async () => {
    vi.mocked(isCI).mockReturnValue(true);

    const result = await installSkills({
      packageManager,
      source: 'refresh',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(packageManager.runPackageCommand).not.toHaveBeenCalled();
    expect(result).toEqual({ result: 'skipped', source: 'ci' });
  });

  it('installs when a coding agent set CI', async () => {
    vi.mocked(isCI).mockReturnValue(true);
    vi.mocked(detectAgent).mockReturnValue({ name: 'claude' });

    const result = await installSkills({
      packageManager,
      source: 'automigration',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(packageManager.runPackageCommand).toHaveBeenCalled();
    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'install', {
      testSupported: true,
      sawEveryStorybook: true,
    });
    expect(result).toEqual({ result: 'installed', source: 'automigration' });
  });

  it.each([
    ['npx', ExecaCommandFailedError],
    ['pnpm', PackageInstallFailedError],
  ])('warns and reports the exit code when the install fails (%s)', async (command, Err) => {
    vi.mocked(packageManager.runPackageCommand).mockRejectedValue(
      new Err({ command, args: [], exitCode: 1, logs: '' })
    );

    const result = await installSkills({
      packageManager,
      source: 'automigration',
      testSupported: true,
      sawEveryStorybook: true,
    });

    expect(result).toEqual({ result: 'failed', source: 'automigration', exitCode: 1 });
    expect(addStorybookAgentInstructions).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      'Could not install the Storybook skills, continuing without them. Install them later with: npx skills@latest add storybookjs/skills#v10.6.0 --yes --agent claude-code universal --copy --skill component-docs write-stories test-stories ui-review storybook-setup storybook-upgrade'
    );
  });
});

describe('refreshAgentInstructions', () => {
  beforeEach(() => {
    vi.mocked(logger.log).mockImplementation(() => {});
  });

  it('updates the section without installing the skills', async () => {
    vi.mocked(addStorybookAgentInstructions).mockResolvedValue([
      { file: 'AGENTS.md', change: 'updated' },
    ]);

    await refreshAgentInstructions({ testSupported: false, sawEveryStorybook: true });

    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'update', {
      testSupported: false,
      sawEveryStorybook: true,
    });
    expect(logger.log).toHaveBeenCalledWith('Updated the Storybook section in AGENTS.md.');
  });

  it('does nothing under CI', async () => {
    vi.mocked(isCI).mockReturnValue(true);

    await refreshAgentInstructions({ testSupported: true, sawEveryStorybook: true });

    expect(addStorybookAgentInstructions).not.toHaveBeenCalled();
  });

  it('updates the section when a coding agent set CI', async () => {
    vi.mocked(isCI).mockReturnValue(true);
    vi.mocked(detectAgent).mockReturnValue({ name: 'claude' });

    await refreshAgentInstructions({ testSupported: true, sawEveryStorybook: true });

    expect(addStorybookAgentInstructions).toHaveBeenCalledWith(PROJECT_ROOT, 'update', {
      testSupported: true,
      sawEveryStorybook: true,
    });
  });
});
