import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { optionalEnvToBoolean } from 'storybook/internal/common';
import { sendTelemetryError, withTelemetry } from 'storybook/internal/core-server';
import { telemetry } from 'storybook/internal/telemetry';

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { Command, Option } from 'commander';

import { NativeConfigLoaderError } from 'storybook/internal/server-errors';

import { CONFIG_LOADER_ENV, CONFIG_LOADER_OPTION } from '../../shared/utils/config-loader.ts';

import { registerToolsPassthrough } from './register.ts';
import { runToolsCommand } from './run.ts';
import type { ToolsRunResult } from './run.ts';

vi.mock('./run.ts', { spy: true });
vi.mock('node:fs/promises', { spy: true });
// Factory mock: a spy of this package loads the real withTelemetry and hangs these CLI tests.
vi.mock('storybook/internal/core-server', () => ({
  withTelemetry: vi.fn(async (_event, _options, run: () => Promise<unknown>) => run()),
  sendTelemetryError: vi.fn(),
}));
vi.mock('storybook/internal/telemetry', { spy: true });

function buildProgram() {
  const program = new Command();
  program.exitOverride();
  const failures: unknown[] = [];
  const handleCommandFailure = vi.fn((logFilePath: string | boolean | undefined) => {
    void logFilePath;
    return async (error: unknown): Promise<never> => {
      failures.push(error);
      return undefined as never;
    };
  });

  const toolsCommand = program
    .command('tools')
    // As in `bin/core.ts`, which registers it on every command.
    .addOption(new Option(CONFIG_LOADER_OPTION.flags, CONFIG_LOADER_OPTION.description))
    .description('Run the agent tools provided by the target Storybook configuration')
    .option(
      '--disable-telemetry',
      'Disable sending telemetry data',
      optionalEnvToBoolean(process.env.STORYBOOK_DISABLE_TELEMETRY)
    )
    .option('--logfile [path]', 'Write all debug logs to the specified file')
    .exitOverride();
  toolsCommand.configureOutput({ writeOut: () => {}, writeErr: () => {} });
  registerToolsPassthrough(program, toolsCommand, handleCommandFailure);

  return { program, toolsCommand, handleCommandFailure, failures };
}

function parse(program: Command, argv: string[]) {
  return program.parseAsync(['node', 'storybook', ...argv]);
}

function toolsCommandPayloads(): unknown[] {
  return vi
    .mocked(telemetry)
    .mock.calls.filter(([eventType]) => eventType === 'tools-command')
    .map(([, payload]) => payload);
}

function successResult(overrides: Partial<ToolsRunResult> = {}): ToolsRunResult {
  return {
    exitCode: 0,
    output: 'ok',
    outcome: { kind: 'success' },
    requestedMode: 'auto',
    attachMode: 'attached',
    host: 'in-process',
    ...overrides,
  };
}

function makeProgram() {
  const program = new Command();
  const toolsCommand = program.command('tools');
  registerToolsPassthrough(program, toolsCommand, () => async (error: unknown) => {
    throw error;
  });
  return program;
}

beforeEach(() => {
  vi.stubEnv('STORYBOOK_DISABLE_TELEMETRY', undefined);
  vi.mocked(runToolsCommand).mockResolvedValue(successResult());
  vi.mocked(writeFile).mockResolvedValue(undefined);
  vi.mocked(withTelemetry).mockImplementation(async (_eventType, _options, run) => run());
  vi.mocked(telemetry).mockResolvedValue(undefined);
  vi.mocked(sendTelemetryError).mockResolvedValue(undefined);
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
  vi.mocked(runToolsCommand).mockReset();
  vi.unstubAllEnvs();
  process.exitCode = undefined;
});

describe('the native config loader hint', () => {
  const hint = 'This command ran with `--config-loader native`.';
  const stderrText = () =>
    vi
      .mocked(process.stderr.write)
      .mock.calls.map(([chunk]) => chunk)
      .join('');
  const errorResult = (output: string) =>
    successResult({
      exitCode: 1,
      output,
      outcome: { kind: 'error', error: new Error(output) },
      attachMode: 'local',
    });

  it('follows a tool that reports a crash under the native loader', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        exitCode: 1,
        output: 'Error: Unhandled rejection in the test runner process',
        outcome: { kind: 'failure' },
        attachMode: 'local',
      })
    );
    await parse(makeProgram(), ['tools', 'test', 'run']);

    expect(stderrText()).toContain(hint);
  });

  it('follows an unexpected failure under the native loader', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');
    vi.mocked(runToolsCommand).mockResolvedValue(
      errorResult('Error: Unhandled rejection in the test runner process')
    );
    await parse(makeProgram(), ['tools', 'test', 'run']);

    expect(stderrText()).toContain(hint);
  });

  it('is not repeated after the native loader error, which names the way back itself', async () => {
    vi.stubEnv(CONFIG_LOADER_ENV, 'native');
    vi.mocked(runToolsCommand).mockResolvedValue(
      errorResult(
        `Could not load the Storybook configuration for this project: ${
          new NativeConfigLoaderError({
            reason: 'Node.js cannot run `.tsx` files natively.',
            certain: true,
            env: CONFIG_LOADER_ENV,
          }).message
        }`
      )
    );
    await parse(makeProgram(), ['tools', 'docs', 'list']);

    expect(stderrText()).not.toContain(hint);
  });

  it.each([
    ['the default loader', 'transform', errorResult('Error: boom')],
    [
      'a usage problem',
      'native',
      successResult({
        exitCode: 1,
        output: 'Unknown flag `--foo`.',
        outcome: { kind: 'intercept', reason: 'invalid-arguments' },
      }),
    ],
    ['a successful run', 'native', successResult({ attachMode: 'local' })],
    [
      "an attached run, which used the dev server's loader",
      'native',
      successResult({
        exitCode: 1,
        output: 'Error: boom',
        outcome: { kind: 'error', error: 'boom' },
      }),
    ],
  ])('stays out of %s', async (_case, loader, result) => {
    vi.stubEnv(CONFIG_LOADER_ENV, loader);
    vi.mocked(runToolsCommand).mockResolvedValue(result);
    await parse(makeProgram(), ['tools', 'test', 'run']);

    expect(stderrText()).not.toContain(hint);
  });
});

describe('the shared --config-loader option', () => {
  it('stays registered once, though the tools help lists it', () => {
    const { toolsCommand } = buildProgram();

    expect(toolsCommand.options.filter((option) => option.long === '--config-loader')).toHaveLength(
      1
    );
  });
});

describe('tools-command telemetry', () => {
  it('fires tools-command with client, modes, and host on success', async () => {
    const { program } = buildProgram();
    await parse(program, ['tools', 'docs', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      {
        toolset: 'docs',
        tool: 'list',
        success: true,
        outcome: 'success',
        client: 'cli',
        requestedMode: 'auto',
        resolvedMode: 'attached',
        attachMode: 'attached',
        host: 'in-process',
        duration: expect.any(Number),
      },
    ]);
    expect(sendTelemetryError).not.toHaveBeenCalled();
  });

  it('merges the handler report into the one tools-command record', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        attachMode: 'local',
        report: {
          toolset: 'stories',
          tool: 'changed',
          event: 'tool:stories_changed',
          payload: {
            storyCount: 4,
            newStoryCount: 1,
            modifiedStoryCount: 3,
            affectedStoryCount: 0,
          },
        },
      })
    );
    await parse(program, ['tools', 'stories', 'changed']);

    expect(toolsCommandPayloads()).toEqual([
      {
        toolset: 'stories',
        tool: 'changed',
        event: 'tool:stories_changed',
        success: true,
        outcome: 'success',
        duration: expect.any(Number),
        client: 'cli',
        requestedMode: 'auto',
        resolvedMode: 'local',
        attachMode: 'local',
        host: 'in-process',
        storyCount: 4,
        newStoryCount: 1,
        modifiedStoryCount: 3,
        affectedStoryCount: 0,
      },
    ]);
  });

  it('names the tool by its registered spelling, not by what the agent typed', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        report: {
          toolset: 'stories',
          tool: 'find-by-component',
          event: 'tool:stories_findByComponent',
          payload: { componentCount: 1 },
        },
      })
    );
    await parse(program, ['tools', 'stories', 'findByComponent']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({ toolset: 'stories', tool: 'find-by-component', componentCount: 1 }),
    ]);
  });

  it('reports an attach-gate outcome from --attach', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        exitCode: 1,
        output: 'No running Storybook',
        outcome: { kind: 'attach-gate', reason: 'no-instance' },
        requestedMode: 'attached',
        attachMode: 'attached',
        host: undefined,
      })
    );
    await parse(program, ['tools', '--attach', 'docs', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({
        toolset: 'docs',
        tool: 'list',
        success: false,
        outcome: 'attach-gate',
        client: 'cli',
        requestedMode: 'attached',
        attachMode: 'attached',
        attachGate: 'no-instance',
      }),
    ]);
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('resolvedMode');
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('host');
    expect(sendTelemetryError).not.toHaveBeenCalled();
  });

  it('names no toolset or tool when the attach gate fired before any was parsed', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        exitCode: 1,
        output: 'No running Storybook',
        outcome: { kind: 'attach-gate', reason: 'no-instance' },
        requestedMode: 'attached',
        attachMode: 'attached',
        host: undefined,
      })
    );
    await parse(program, ['tools', '--attach']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({ success: false, outcome: 'attach-gate' }),
    ]);
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('toolset');
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('tool');
  });

  it('keeps requestedMode auto and attachGate on a successful local fallback', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        requestedMode: 'auto',
        attachMode: 'local',
        host: 'in-process',
        fallbackReason: 'no-instance',
        fallbackNotice: 'Falling back',
      })
    );
    await parse(program, ['tools', 'docs', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({
        toolset: 'docs',
        tool: 'list',
        success: true,
        outcome: 'success',
        client: 'cli',
        requestedMode: 'auto',
        resolvedMode: 'local',
        attachMode: 'local',
        host: 'in-process',
        attachGate: 'no-instance',
      }),
    ]);
  });

  it('fires interceptReason without a resolved host', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue({
      exitCode: 1,
      output: 'Unknown toolset',
      outcome: { kind: 'intercept', reason: 'unknown-toolset' },
      requestedMode: 'auto',
      attachMode: 'auto',
    });
    await parse(program, ['tools', 'nope', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({
        toolset: 'nope',
        tool: 'list',
        success: false,
        outcome: 'intercept',
        interceptReason: 'unknown-toolset',
        client: 'cli',
        requestedMode: 'auto',
        attachMode: 'auto',
      }),
    ]);
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('resolvedMode');
    expect(toolsCommandPayloads()[0]).not.toHaveProperty('host');
  });

  it('routes unexpected errors through the sanitized error path', async () => {
    const { program } = buildProgram();
    const error = new Error('connection reset');
    vi.mocked(runToolsCommand).mockResolvedValue({
      exitCode: 1,
      output: 'Failed',
      outcome: { kind: 'error', error },
      requestedMode: 'attached',
      attachMode: 'attached',
      host: 'in-process',
    });
    await parse(program, ['tools', 'docs', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({
        toolset: 'docs',
        tool: 'list',
        success: false,
        outcome: 'error',
        client: 'cli',
      }),
    ]);
    expect(sendTelemetryError).toHaveBeenCalledWith(error, 'tools-command', {
      cliOptions: {
        disableTelemetry: undefined,
        logfile: undefined,
        configDir: resolve(process.cwd(), '.storybook'),
      },
    });
  });

  it('does not fire tools-command for help lookups', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue({
      exitCode: 0,
      output: 'help',
      outcome: { kind: 'help' },
      requestedMode: 'auto',
      attachMode: 'local',
      host: 'in-process',
    });
    await parse(program, ['tools', '--help']);

    expect(toolsCommandPayloads()).toEqual([]);
    expect(withTelemetry).toHaveBeenCalledWith(
      'tools-command',
      expect.objectContaining({ skipBoot: true }),
      expect.any(Function)
    );
  });

  it.each([
    [['tools'], true],
    [['tools', 'docs'], true],
    [['tools', 'docs', '--help'], true],
    [['tools', 'docs', 'list', '--help'], true],
    [['tools', 'docs', '-h'], true],
    [['tools', '--help', 'docs', 'list'], true],
    [['tools', 'docs', 'list', '--json', '--help'], true],
    [['tools', 'unknown-toolset'], true],
    [['tools', 'docs', '--help', '--input', 'not-json'], false],
    [['tools', 'docs', 'list'], false],
  ])('sends a boot event for `%s` only when it runs a tool', async (argv, skipBoot) => {
    const { program } = buildProgram();
    await parse(program, argv);

    expect(withTelemetry).toHaveBeenCalledWith(
      'tools-command',
      expect.objectContaining({ skipBoot }),
      expect.any(Function)
    );
  });

  it('collapses non-command-shaped names to a placeholder', async () => {
    const { program } = buildProgram();
    await parse(program, ['tools', './projects/secret-app', 'list']);

    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({ toolset: '(invalid)', tool: 'list' }),
    ]);
  });

  it('reports combining --attach and --no-attach as an intercept', async () => {
    const { program } = buildProgram();
    await parse(program, ['tools', '--attach', '--no-attach', 'docs', 'list']);

    expect(runToolsCommand).not.toHaveBeenCalled();
    expect(toolsCommandPayloads()).toEqual([
      expect.objectContaining({
        toolset: 'docs',
        tool: 'list',
        success: false,
        outcome: 'intercept',
        interceptReason: 'invalid-arguments',
        client: 'cli',
        requestedMode: 'auto',
        attachMode: 'auto',
      }),
    ]);
  });

  it('hands a --port before the toolset name to the command as the raw port', async () => {
    const { program } = buildProgram();
    await parse(program, ['tools', '--port', '6006', 'docs', 'list']);

    expect(runToolsCommand).toHaveBeenCalledWith(
      expect.objectContaining({ toolset: 'docs', tool: 'list', port: '6006' })
    );
  });

  it('prints the multi-instance notice on stderr, never into the result output', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        output: 'result markdown',
        multiInstanceNotice: 'Warning: Multiple Storybook instances match this project.',
      })
    );
    const stdoutSpy = vi.mocked(process.stdout.write);
    const stderrSpy = vi.mocked(process.stderr.write);

    await parse(program, ['tools', 'docs', 'list']);

    const stdoutText = stdoutSpy.mock.calls.map(([chunk]) => chunk).join('');
    const stderrText = stderrSpy.mock.calls.map(([chunk]) => chunk).join('');
    expect(stderrText).toContain('Multiple Storybook instances');
    expect(stdoutText).toContain('result markdown');
    expect(stdoutText).not.toContain('Multiple Storybook instances');
  });

  it('records that the attach resolved among multiple matches', async () => {
    const { program } = buildProgram();
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        multiInstanceNotice: 'Warning: Multiple Storybook instances',
        multipleMatches: true,
      })
    );

    await parse(program, ['tools', 'docs', 'list']);

    expect(toolsCommandPayloads()).toEqual([expect.objectContaining({ multipleMatches: true })]);
  });

  it('passes --disable-telemetry through to withTelemetry', async () => {
    const { program } = buildProgram();
    await parse(program, ['tools', '--disable-telemetry', 'docs', 'list']);

    expect(withTelemetry).toHaveBeenCalledWith(
      'tools-command',
      expect.objectContaining({
        cliOptions: expect.objectContaining({ disableTelemetry: true }),
        fallbackTelemetryState: true,
      }),
      expect.any(Function)
    );
  });
});

describe('the --json stream contract', () => {
  let stdoutSpy: MockInstance<typeof process.stdout.write>;
  let stderrSpy: MockInstance<typeof process.stderr.write>;

  beforeEach(() => {
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation((_chunk, ...args) => {
      const callback = args.find((arg) => typeof arg === 'function');
      callback?.();
      return true;
    });
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.mocked(withTelemetry).mockImplementation(async (_event, _options, run) => {
      process.stdout.write('noise during telemetry resolution\n');
      return run();
    });
    vi.mocked(telemetry).mockImplementation(async () => {
      process.stdout.write('noise after the result\n');
    });
    vi.mocked(runToolsCommand).mockImplementation(async () => {
      process.stdout.write('noise during the run\n');
      return successResult({ output: '{"ok":true}' });
    });
  });

  it('prints only the result on stdout; every mid-command write lands on stderr', async () => {
    const originalWrite = process.stdout.write;

    await makeProgram().parseAsync(['tools', 'docs', 'list', '--json'], { from: 'user' });

    expect(stdoutSpy).toHaveBeenCalledTimes(1);
    expect(stdoutSpy.mock.calls[0][0]).toBe('{"ok":true}\n');
    const stderrText = stderrSpy.mock.calls.map(([chunk]) => chunk).join('');
    expect(stderrText).toContain('noise during telemetry resolution');
    expect(stderrText).toContain('noise during the run');
    expect(stderrText).toContain('noise after the result');
    expect(process.stdout.write).toBe(originalWrite);
  });

  it('keeps the multi-instance notice off the --json stdout', async () => {
    // The notice write awaits its flush callback, unlike the fire-and-forget noise writes above.
    stderrSpy.mockImplementation((_chunk, ...args) => {
      const callback = args.find((arg) => typeof arg === 'function');
      callback?.();
      return true;
    });
    vi.mocked(runToolsCommand).mockResolvedValue(
      successResult({
        output: '{"ok":true}',
        multiInstanceNotice: 'Warning: Multiple Storybook instances',
      })
    );

    await makeProgram().parseAsync(['tools', 'docs', 'list', '--json'], { from: 'user' });

    expect(stdoutSpy).toHaveBeenCalledTimes(1);
    expect(stdoutSpy.mock.calls[0][0]).toBe('{"ok":true}\n');
    const stderrText = stderrSpy.mock.calls.map(([chunk]) => chunk).join('');
    expect(stderrText).toContain('Multiple Storybook instances');
  });

  it('restores stdout when the command fails', async () => {
    const originalWrite = process.stdout.write;
    vi.mocked(withTelemetry).mockRejectedValueOnce(new Error('boom'));

    await expect(
      makeProgram().parseAsync(['tools', 'docs', 'list', '--json'], { from: 'user' })
    ).rejects.toThrow('boom');

    expect(process.stdout.write).toBe(originalWrite);
  });

  it('leaves stdout alone without --json', async () => {
    vi.mocked(runToolsCommand).mockImplementation(async () => {
      process.stdout.write('noise during the run\n');
      return successResult({ output: 'markdown result' });
    });

    await makeProgram().parseAsync(['tools', 'docs', 'list'], { from: 'user' });

    const stdoutText = stdoutSpy.mock.calls.map(([chunk]) => chunk).join('');
    expect(stdoutText).toContain('noise during the run');
    expect(stdoutText).toContain('markdown result\n');
    expect(stderrSpy).not.toHaveBeenCalled();
  });
});
