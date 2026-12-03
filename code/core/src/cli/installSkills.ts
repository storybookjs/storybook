import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { JsPackageManager } from 'storybook/internal/common';
import { effects, getProjectRoot, isCI, versions } from 'storybook/internal/common';
import { CLI_COLORS, logger } from 'storybook/internal/node-logger';
import { detectAgent, isTelemetryModuleEnabled } from 'storybook/internal/telemetry';
import { SupportedBuilder, SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import {
  type AgentInstructionsInputs,
  type AgentInstructionsMode,
  addStorybookAgentInstructions,
} from './agentInstructions.ts';

const SKILLS_REPO = 'storybookjs/skills';

// Skills that only the plugins have. `storybook-init` adds Storybook to a project without one, and
// a project gets its skills from the Storybook it already has.
export const PLUGIN_ONLY_SKILLS = ['storybook-init'];

// The skills a project gets: every skill of the plugins except the plugin-only ones.
const PROJECT_SKILLS = [
  'component-docs',
  'write-stories',
  'test-stories',
  'ui-review',
  'storybook-setup',
  'storybook-upgrade',
];

// Skills that a project no longer gets, so an install removes them from a project that has them:
// those of 11.0 prereleases that the skills repository no longer has, and the plugin-only ones,
// which the stable 11.0 releases installed.
const REMOVED_SKILLS = ['stories', 'ui-workflow', ...PLUGIN_ONLY_SKILLS];

export type SkillsSource = 'ai-feature' | 'refresh' | 'automigration';

export type SkillsInstallResult = {
  result: 'installed' | 'skipped' | 'failed';
  source: SkillsSource | 'ci';
  exitCode?: number;
};

/**
 * Whether init and upgrade offer the skills for this project: the frameworks that have, or are
 * getting, a docgen server for the docs workflow of the skills.
 */
export function supportsSkills(
  renderer: SupportedRenderer | undefined,
  framework: SupportedFramework | null | undefined
): boolean {
  // React Native reports the React renderer without a framework, and has no docgen provider.
  if (!framework) {
    return false;
  }
  return (
    renderer === SupportedRenderer.REACT ||
    renderer === SupportedRenderer.SVELTE ||
    renderer === SupportedRenderer.WEB_COMPONENTS ||
    renderer === SupportedRenderer.SOLID ||
    renderer === SupportedRenderer.ASTRO ||
    framework === SupportedFramework.VUE3_VITE ||
    framework === SupportedFramework.ANGULAR_VITE
  );
}

/** Whether `storybook skills setup` supports this project, so init can print its prompt. */
export function supportsAiSetup(
  renderer: SupportedRenderer | undefined,
  builder: SupportedBuilder | undefined,
  framework: SupportedFramework | null | undefined
): boolean {
  if (framework === SupportedFramework.REACT_NATIVE_WEB_VITE || builder !== SupportedBuilder.VITE) {
    return false;
  }
  return (
    renderer === SupportedRenderer.REACT ||
    renderer === SupportedRenderer.VUE3 ||
    renderer === SupportedRenderer.ANGULAR
  );
}

/**
 * Whether the skills step skips this run because it runs in CI. Coding agents set `CI=true` on
 * their own to avoid prompts, so a run that an agent started is not CI here: it is the agent's
 * project that would end up without the skills.
 */
export function skipsSkillsInCI(): boolean {
  return !!isCI() && !detectAgent();
}

// Matches the repository in any form the lock records (`owner/repo`, a URL, or an SSH remote), but
// not a fork with a longer name such as `storybookjs/skills-fork`.
const isSkillsRepo = (source: string) =>
  /(^|[/:])storybookjs\/skills(\.git)?\/?(#.*)?$/i.test(source);

async function getStorybookSkillNames(): Promise<string[]> {
  try {
    const lock: { skills?: Record<string, { source?: string }> } = JSON.parse(
      await readFile(join(getProjectRoot(), 'skills-lock.json'), 'utf8')
    );
    return Object.entries(lock.skills ?? {})
      .filter(([, skill]) => skill.source !== undefined && isSkillsRepo(skill.source))
      .map(([name]) => name);
  } catch {
    return [];
  }
}

/** Whether the project has skills from the official Storybook skills repository installed. */
export async function hasStorybookSkills(): Promise<boolean> {
  return (await getStorybookSkillNames()).length > 0;
}

/**
 * Install the official Storybook skills into the project root through Vercel's `skills` CLI, and
 * add the section that tells agents when to use them to `AGENTS.md`.
 *
 * A refresh only updates a section that still has Storybook's markers, so a section without them
 * and a removed section stay that way, unless the refresh replaces the `stories` skill of an 11.0
 * prerelease. Skips CI (see {@link skipsSkillsInCI}), and a failed install is reported in the result
 * instead of thrown.
 */
export async function installSkills({
  packageManager,
  source,
  stdio = 'inherit',
  testSupported,
  sawEveryStorybook,
}: {
  packageManager: JsPackageManager;
  source: SkillsSource;
  /** `pipe` keeps the `skills` CLI output out of a running task log. */
  stdio?: 'inherit' | 'pipe';
  /**
   * A Storybook of the project lists `@storybook/addon-vitest` in its main config, so the
   * `AGENTS.md` section gets its test step.
   */
  testSupported: boolean;
  /** The caller read the main config of every Storybook of the project. */
  sawEveryStorybook: boolean;
}): Promise<SkillsInstallResult> {
  if (skipsSkillsInCI()) {
    return { result: 'skipped', source: 'ci' };
  }

  const removedSkills = (await getStorybookSkillNames()).filter((name) =>
    REMOVED_SKILLS.includes(name)
  );
  const skillsRef = `${SKILLS_REPO}#v${versions.storybook}`;
  const args = [
    'skills@latest',
    'add',
    skillsRef,
    '--yes',
    '--agent',
    'claude-code',
    'universal',
    '--copy',
    '--skill',
    ...PROJECT_SKILLS,
  ];

  const command = packageManager.getRemoteRunCommand(args);
  logger.log(CLI_COLORS.cta(command));
  try {
    await effects.runCommand(command, () =>
      packageManager.runPackageCommand({
        args,
        useRemotePkg: true,
        cwd: getProjectRoot(),
        stdio,
        env: isTelemetryModuleEnabled() ? {} : { DISABLE_TELEMETRY: '1' },
        timeout: 120_000,
      })
    );
  } catch (error) {
    logger.warn(
      `Could not install the Storybook skills, continuing without them. Install them later with: ${packageManager.getRemoteRunCommand(args)}`
    );
    logger.debug(error);
    // pnpm and Yarn Berry failures arrive as package-install errors because the args contain `add`
    const exitCode = (error as { data?: { exitCode?: unknown } } | undefined)?.data?.exitCode;
    return {
      result: 'failed',
      source,
      exitCode: typeof exitCode === 'number' ? exitCode : undefined,
    };
  }

  if (removedSkills.length > 0) {
    await removeSkills(packageManager, removedSkills, stdio);
  }
  // The `stories` skill had no section yet. `ui-workflow` came with one, so a project without it
  // removed it.
  await addAgentInstructions(
    source === 'refresh' && !removedSkills.includes('stories') ? 'update' : 'install',
    { testSupported, sawEveryStorybook }
  );

  logger.log(
    `If you want to remove the Storybook skills, run "${packageManager.getRemoteRunCommand(['skills@latest', 'remove'])}"`
  );
  return { result: 'installed', source };
}

async function removeSkills(
  packageManager: JsPackageManager,
  names: string[],
  stdio: 'inherit' | 'pipe'
): Promise<void> {
  const args = ['skills@latest', 'remove', ...names, '--yes'];
  try {
    await effects.runCommand(packageManager.getRemoteRunCommand(args), () =>
      packageManager.runPackageCommand({
        args,
        useRemotePkg: true,
        cwd: getProjectRoot(),
        stdio,
        env: isTelemetryModuleEnabled() ? {} : { DISABLE_TELEMETRY: '1' },
        timeout: 120_000,
      })
    );
  } catch (error) {
    logger.warn(
      `Could not remove the replaced Storybook skills ${names.join(', ')}. Remove them with: ${packageManager.getRemoteRunCommand(args)}`
    );
    logger.debug(error);
    return;
  }
  logger.log(`Removed the Storybook skills that a project no longer gets: ${names.join(', ')}.`);
}

const listFiles = (files: string[]) =>
  new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(files);

async function addAgentInstructions(
  mode: AgentInstructionsMode,
  inputs: AgentInstructionsInputs
): Promise<void> {
  try {
    const changes = await addStorybookAgentInstructions(getProjectRoot(), mode, inputs);
    const added = changes.filter(({ change }) => change === 'added').map(({ file }) => file);
    const updated = changes.filter(({ change }) => change === 'updated').map(({ file }) => file);
    if (added.length > 0) {
      logger.log(
        `Added a Storybook section to ${listFiles(added)} that tells agents when to use the skills. Storybook keeps it current on upgrade: remove its markers to keep your own edits, or remove the section to opt out of the workflow.`
      );
    }
    if (updated.length > 0) {
      logger.log(`Updated the Storybook section in ${listFiles(updated)}.`);
    }
  } catch (error) {
    logger.warn(
      mode === 'update'
        ? 'Could not update the Storybook section for agents in AGENTS.md.'
        : 'Could not add the Storybook section for agents to AGENTS.md.'
    );
    logger.debug(error);
  }
}

/**
 * Bring the section between Storybook's markers in `AGENTS.md` up to date without installing the
 * skills, for `storybook upgrade` in a project that got the skills from a plugin or by hand. Adds
 * nothing, and skips CI like {@link installSkills}.
 */
export async function refreshAgentInstructions(inputs: AgentInstructionsInputs): Promise<void> {
  if (skipsSkillsInCI()) {
    return;
  }
  await addAgentInstructions('update', inputs);
}
