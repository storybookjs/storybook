import { experimental_loadStorybook, withTelemetry } from 'storybook/internal/core-server';
import { telemetry } from 'storybook/internal/telemetry';
import type { CLIOptions } from 'storybook/internal/types';

import type { Command } from 'commander';

import { resolveStorybookConfigDir } from '../tools/config-dir.ts';
import type { CommandFailureHandler } from '../tools/register.ts';
import { getSetupMarkdownOutput } from './content/setup-prompts/index.ts';
import { resolveSkillInputs } from './inputs.ts';
import { withNativeProbe } from './native-probe.ts';
import { getProjectInfo } from './project-info.ts';
import { recordSetupRun } from './record-setup-run.ts';
import {
  SKILLS_OPTION_SPECS,
  resolveSkillsIntent,
  runSkillsCommand,
  type SkillsRunDeps,
  type SkillsRunResult,
} from './run.ts';

type SkillsCommandOptions = {
  cwd?: string;
  configDir?: string;
  help?: boolean;
  all?: boolean;
  mcp?: boolean;
  /** From the shared command options in `bin/core.ts`; consumed by `withTelemetry`. */
  disableTelemetry?: boolean;
  /** From the shared command options in `bin/core.ts`; consumed by the failure handler. */
  logfile?: string | boolean;
};

export function registerSkillsCommand(
  program: Command,
  skillsCommand: Command,
  handleCommandFailure: CommandFailureHandler
): void {
  program.enablePositionalOptions();

  skillsCommand
    .helpOption(false)
    .helpCommand(false)
    .usage('[options] [id]')
    .argument('[tokens...]', 'A skill id from `storybook skills --help`');

  for (const { flags, description } of SKILLS_OPTION_SPECS) {
    // The shared options from `bin/core.ts`, such as `--config-loader`, are listed only for the help.
    if (skillsCommand.options.some((option) => option.flags === flags)) {
      continue;
    }
    skillsCommand.option(flags, description);
  }

  skillsCommand.action(async (tokens: string[], options: SkillsCommandOptions) => {
    const configDir = resolveStorybookConfigDir({ cwd: options.cwd, configDir: options.configDir });
    const cliOptions: CLIOptions = {
      disableTelemetry: options.disableTelemetry,
      logfile: options.logfile,
      configDir,
    };
    const invocation = {
      tokens: tokens ?? [],
      help: options.help,
      all: options.all,
      mcp: options.mcp,
      target: { cwd: options.cwd, configDir: options.configDir },
    };
    const intent = resolveSkillsIntent(invocation);
    // Skills that load the config and print commands try the native config loader first. The probe
    // covers the whole run, as reading the config can import more files after it loaded.
    const probe =
      !options.mcp && (intent.kind === 'all' || (intent.kind === 'get' && intent.id !== 'setup'));
    const run = async () => {
      const result = probe
        ? await withNativeProbe(configDir, async () => {
            const probed = await runSkillsCommand(invocation, defaultDeps());
            if (probed.exitCode !== 0) {
              throw new Error(probed.errorOutput);
            }
            return probed;
          })
        : await runSkillsCommand(invocation, defaultDeps());
      await printResult(result);
      if (result.setupRun) {
        await recordSetupRun(result.setupRun);
      }
      if (result.skill) {
        await telemetry(
          'skills-get',
          { skill: result.skill, ...(options.mcp ? { mcp: true } : {}) },
          { configDir: cliOptions.configDir }
        );
      }
    };
    if (intent.kind === 'catalog') {
      await run();
    } else {
      await withTelemetry('skills-get', { cliOptions, fallbackTelemetryState: true }, run).catch(
        handleCommandFailure(options.logfile)
      );
    }
    // Exit explicitly: loading the target Storybook configuration may leave live handles
    // behind that natural drain cannot clear (mirrors `cli/tools/register.ts`).
    process.exit();
  });
}

function defaultDeps(): SkillsRunDeps {
  return {
    loadStorybook: experimental_loadStorybook,
    resolveSkillInputs,
    getProjectInfo,
    getSetupMarkdown: getSetupMarkdownOutput,
  };
}

async function printResult(result: SkillsRunResult): Promise<void> {
  if (result.errorOutput) {
    await new Promise<void>((done) =>
      process.stderr.write(`${result.errorOutput}\n`, () => done())
    );
  }
  if (result.output) {
    await new Promise<void>((done) => process.stdout.write(`${result.output}\n`, () => done()));
  }
  if (result.exitCode !== 0) {
    process.exitCode = result.exitCode;
  }
}
