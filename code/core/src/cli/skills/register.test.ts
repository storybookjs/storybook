import { optionalEnvToBoolean } from 'storybook/internal/common';
import { withTelemetry } from 'storybook/internal/core-server';
import { telemetry } from 'storybook/internal/telemetry';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Command, Option } from 'commander';

import { CONFIG_LOADER_OPTION } from '../../shared/utils/config-loader.ts';

import type { ProjectInfo } from './project-info.ts';
import { recordSetupRun } from './record-setup-run.ts';
import { registerSkillsCommand } from './register.ts';
import { withNativeProbe } from './native-probe.ts';
import { runSkillsCommand } from './run.ts';

vi.mock('./run.ts', { spy: true });
vi.mock('./native-probe.ts', () => ({
  withNativeProbe: vi.fn((_configDir: string, run: () => unknown) => run()),
}));
vi.mock('./record-setup-run.ts', () => ({ recordSetupRun: vi.fn() }));
vi.mock('storybook/internal/core-server', () => ({
  withTelemetry: vi.fn(async (_event, _options, run: () => Promise<unknown>) => run()),
  experimental_loadStorybook: vi.fn(),
}));
vi.mock('storybook/internal/telemetry', { spy: true });

function buildProgram() {
  const program = new Command();
  program.exitOverride();
  const handleCommandFailure = vi.fn(() => async (error: unknown): Promise<never> => {
    throw error;
  });

  const skillsCommand = program
    .command('skills')
    // As in `bin/core.ts`, which registers it on every command.
    .addOption(new Option(CONFIG_LOADER_OPTION.flags, CONFIG_LOADER_OPTION.description))
    .description('Agent skills served by the target Storybook configuration')
    .option(
      '--disable-telemetry',
      'Disable sending telemetry data',
      optionalEnvToBoolean(process.env.STORYBOOK_DISABLE_TELEMETRY)
    )
    .option('--logfile [path]', 'Write all debug logs to the specified file')
    .exitOverride();
  skillsCommand.configureOutput({ writeOut: () => {}, writeErr: () => {} });
  registerSkillsCommand(program, skillsCommand, handleCommandFailure);

  return { program, skillsCommand };
}

function parse(program: Command, argv: string[]) {
  return program.parseAsync(['node', 'storybook', ...argv]);
}

beforeEach(() => {
  vi.mocked(runSkillsCommand).mockResolvedValue({
    output: 'ok',
    exitCode: 0,
    skill: 'ui-review',
  });
  vi.mocked(withTelemetry).mockImplementation(async (_eventType, _options, run) => run());
  vi.mocked(telemetry).mockResolvedValue(undefined);
  vi.spyOn(process.stdout, 'write').mockImplementation((_chunk, ...args) => {
    const callback = args.find((arg) => typeof arg === 'function');
    callback?.();
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((_chunk, ...args) => {
    const callback = args.find((arg) => typeof arg === 'function');
    callback?.();
    return true;
  });
  vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(runSkillsCommand).mockReset();
  vi.mocked(withNativeProbe).mockClear();
  process.exitCode = undefined;
});

describe('registerSkillsCommand', () => {
  it('keeps the shared --config-loader option registered once, though the skills help lists it', () => {
    const { skillsCommand } = buildProgram();

    expect(
      skillsCommand.options.filter((option) => option.long === '--config-loader')
    ).toHaveLength(1);
  });

  it('tries the native config loader for a skill that prints commands', async () => {
    const { program } = buildProgram();
    await parse(program, ['skills', 'ui-review']);

    expect(withNativeProbe).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an MCP skill, which names no commands', ['skills', 'ui-review', '--mcp']],
    ['the setup skill, which does not load the config', ['skills', 'setup']],
    ['the catalog', ['skills']],
  ])('does not try it for %s', async (_case, argv) => {
    const { program } = buildProgram();
    await parse(program, argv);

    expect(withNativeProbe).not.toHaveBeenCalled();
  });

  it('counts a run that ends with an error as a failed native load', async () => {
    vi.mocked(runSkillsCommand).mockResolvedValue({
      output: '',
      errorOutput: 'Could not load the Storybook configuration for this project',
      exitCode: 1,
    });
    let probedRun: (() => Promise<unknown>) | undefined;
    vi.mocked(withNativeProbe).mockImplementationOnce(async (_configDir, run) => {
      probedRun = run;
      return { output: '', exitCode: 1 };
    });
    const { program } = buildProgram();
    await parse(program, ['skills', 'ui-review']);

    await expect(probedRun?.()).rejects.toThrow('Could not load the Storybook configuration');
  });

  it('passes a bare skill id through as tokens', async () => {
    const { program } = buildProgram();
    await parse(program, ['skills', 'ui-review']);

    expect(vi.mocked(runSkillsCommand).mock.calls[0]?.[0]).toEqual({
      tokens: ['ui-review'],
      help: undefined,
      all: undefined,
      mcp: undefined,
      target: { cwd: undefined, configDir: undefined },
    });
  });

  it('forwards `--mcp` and records it in telemetry', async () => {
    const { program } = buildProgram();
    await parse(program, ['skills', 'ui-review', '--mcp']);

    expect(vi.mocked(runSkillsCommand).mock.calls[0]?.[0]).toMatchObject({
      tokens: ['ui-review'],
      mcp: true,
    });
    expect(telemetry).toHaveBeenCalledWith(
      'skills-get',
      { skill: 'ui-review', mcp: true },
      expect.anything()
    );
  });

  it('forwards `--all` as a flag, not a token', async () => {
    vi.mocked(runSkillsCommand).mockResolvedValue({
      output: 'everything',
      exitCode: 0,
      skill: 'all',
    });
    const { program } = buildProgram();
    await parse(program, ['skills', '--all']);

    expect(vi.mocked(runSkillsCommand).mock.calls[0]?.[0]).toMatchObject({
      tokens: [],
      all: true,
    });
    expect(telemetry).toHaveBeenCalledWith('skills-get', { skill: 'all' }, expect.anything());
  });

  it('records the setup run when the setup skill was served', async () => {
    const setupRun = { projectInfo: { configDir: '.storybook' } as ProjectInfo, prompt: 'setup' };
    vi.mocked(runSkillsCommand).mockResolvedValue({
      output: '# Storybook Setup',
      exitCode: 0,
      skill: 'setup',
      setupRun,
    });
    const { program } = buildProgram();
    await parse(program, ['skills', 'setup']);

    expect(recordSetupRun).toHaveBeenCalledWith(setupRun);
  });

  it('does not record a setup run for other skills', async () => {
    const { program } = buildProgram();
    await parse(program, ['skills', 'ui-review']);

    expect(recordSetupRun).not.toHaveBeenCalled();
  });

  it('does not intercept `help` as commander help', async () => {
    const { program } = buildProgram();
    await parse(program, ['skills', 'help', 'ui-review']);

    expect(vi.mocked(runSkillsCommand).mock.calls[0]?.[0]).toMatchObject({
      tokens: ['help', 'ui-review'],
    });
  });

  it('forwards `-h` after a skill id', async () => {
    vi.mocked(runSkillsCommand).mockResolvedValue({ output: 'usage', exitCode: 0 });
    const { program } = buildProgram();
    await parse(program, ['skills', 'write-stories', '-h']);

    expect(vi.mocked(runSkillsCommand).mock.calls[0]?.[0]).toMatchObject({
      tokens: ['write-stories'],
      help: true,
    });
    expect(telemetry).not.toHaveBeenCalled();
  });
});
