import { HandledError, getEnvConfig, optionalEnvToBoolean } from 'storybook/internal/common';
import { logTracker, logger } from 'storybook/internal/node-logger';
import { addToGlobalContext } from 'storybook/internal/telemetry';

import { Option, program } from 'commander';
import leven from 'leven';
import picocolors from 'picocolors';

import { version } from '../../package.json';
import { registerSkillsCommand } from '../cli/skills/register.ts';
import { registerToolsPassthrough } from '../cli/tools/register.ts';
import { build } from '../cli/build.ts';
import { buildIndex as index } from '../cli/buildIndex.ts';
import { globalSettings } from '../cli/globalSettings.ts';
import { CONFIG_LOADER_ENV, configLoaders } from '../shared/utils/module.ts';
import { registerDevCommand } from './dev-command.ts';

addToGlobalContext('cliVersion', version);
process.env.STORYBOOK = 'true';

/**
 * Core CLI for Storybook.
 *
 * This module provides the core CLI for Storybook, handling the following commands:
 *
 * - `dev`: Start the Storybook development server
 * - `build`: Build the Storybook static files
 * - `index`: Generate the Storybook index file
 * - `tools`: Agent tools derived from the target Storybook configuration's registered toolsets
 *
 * The dispatch CLI at ./dispatcher.ts routes commands to this core CLI.
 */

const handleCommandFailure = async (logFilePath: string | boolean): Promise<never> => {
  try {
    const logFile = await logTracker.writeToFile(logFilePath);
    logger.log(`Debug logs are written to: ${logFile}`);
  } catch {}
  logger.outro('Storybook exited with an error');
  process.exit(1);
};

const command = (name: string) =>
  program
    .command(name)
    .option(
      '--disable-telemetry',
      'Disable sending telemetry data',
      optionalEnvToBoolean(process.env.STORYBOOK_DISABLE_TELEMETRY)
    )
    .option('--debug', 'Get more logs in debug mode', false)
    .option('--enable-crash-reports', 'Enable sending crash reports to telemetry data')
    .addOption(
      new Option('--loglevel <level>', 'Define log level')
        .choices(['trace', 'debug', 'info', 'warn', 'error', 'silent'])
        .default('info')
    )
    .addOption(
      new Option(
        '--config-loader <loader>',
        'How to load .storybook/main.ts and the files it imports: "transform" (default) or "native", which uses Node.js type stripping. Does not change how the builder loads vite.config.ts'
      )
        .choices(configLoaders)
        .env(CONFIG_LOADER_ENV)
    )
    .option(
      '--logfile [path]',
      'Write all debug logs to the specified file at the end of the run. Defaults to debug-storybook.log when [path] is not provided'
    )
    .hook('preAction', async (self) => {
      try {
        const options = self.opts();
        if (options.configLoader) {
          process.env[CONFIG_LOADER_ENV] = options.configLoader;
        }
        const loglevel = options.debug ? 'debug' : options.loglevel;
        logger.setLogLevel(loglevel);

        if (options.logfile) {
          logTracker.enableLogWriting();
        }

        await globalSettings();
      } catch (e) {
        logger.error('Error loading global settings:\n' + String(e));
      }
    })
    .hook('postAction', async (command) => {
      if (logTracker.shouldWriteLogsToFile) {
        try {
          const logFile = await logTracker.writeToFile(command.getOptionValue('logfile'));
          logger.outro(`Debug logs are written to: ${logFile}`);
        } catch {}
      }
      // Exit explicitly so Node won't hang on Windows due to lingering file handles
      if (command.name() === 'build') {
        process.exit(0);
      }
    });

registerDevCommand(command, handleCommandFailure);

command('build')
  .option('-o, --output-dir <dir-name>', 'Directory where to store built files')
  .option('-c, --config-dir <dir-name>', 'Directory where to load Storybook configurations from')
  .option('--quiet', 'Suppress verbose build output')
  .option('--debug-webpack', 'Display final webpack configurations for debugging purposes')
  .option(
    '--webpack-stats-json [directory]',
    'Write Webpack stats JSON to disk (synonym for `--stats-json`)'
  )
  .option('--stats-json [directory]', 'Write stats JSON to disk')
  .option('--docs', 'Build a documentation-only site using addon-docs')
  .option('--test', 'Build stories optimized for testing purposes.')
  .option('--preview-only', 'Use the preview without the manager UI')
  .action(async (options) => {
    const { env } = process;
    env.NODE_ENV = env.NODE_ENV || 'production';

    const { default: packageJson } = await import('storybook/package.json', {
      with: { type: 'json' },
    });

    logger.intro(`Building ${packageJson.name} v${packageJson.version}`);

    // The key is the field created in `options` variable for
    // each command line argument. Value is the env variable.
    getEnvConfig(options, {
      staticDir: 'SBCONFIG_STATIC_DIR',
      outputDir: 'SBCONFIG_OUTPUT_DIR',
      configDir: 'SBCONFIG_CONFIG_DIR',
    });

    await build({
      ...options,
      packageJson,
      test: !!options.test || optionalEnvToBoolean(process.env.SB_TESTBUILD),
    }).catch(() => {
      logger.outro('Storybook exited with an error');
      process.exit(1);
    });

    logger.outro('Storybook build completed successfully');
  });

command('index')
  .option('-o, --output-file <file-name>', 'JSON file to output index')
  .option('-c, --config-dir <dir-name>', 'Directory where to load Storybook configurations from')
  .option('--quiet', 'Suppress verbose build output')
  .action(async (options) => {
    const { env } = process;
    env.NODE_ENV = env.NODE_ENV || 'production';

    const { default: packageJson } = await import('storybook/package.json', {
      with: { type: 'json' },
    });

    logger.log(picocolors.bold(`${packageJson.name} v${packageJson.version}\n`));

    // The key is the field created in `options` variable for
    // each command line argument. Value is the env variable.
    getEnvConfig(options, {
      configDir: 'SBCONFIG_CONFIG_DIR',
      outputFile: 'SBCONFIG_OUTPUT_FILE',
    });

    await index({
      ...options,
      packageJson,
    }).catch(() => process.exit(1));
  });

// Like `handleCommandFailure`, but curried and surfacing the error, matching the signature the
// `tools` and `skills` command handlers expect.
const handleCliCommandFailure =
  (logFilePath: string | boolean | undefined) =>
  async (error: unknown): Promise<never> => {
    if (!(error instanceof HandledError)) {
      logger.error(String(error));
    }
    return handleCommandFailure(logFilePath ?? false);
  };

// `storybook tools <toolset> <tool>`: runs the toolsets registered by the target Storybook
// configuration in this process, disconnected from any dev server (storybookjs/storybook#35716).
const toolsCommand = command('tools').description(
  'Run the agent tools provided by the target Storybook configuration'
);
registerToolsPassthrough(program, toolsCommand, handleCliCommandFailure);

// `storybook skills`: agent-facing instruction documents served by the target Storybook
// configuration (storybookjs/storybook#35526, Milestone 6).
const skillsCommand = command('skills').description(
  'Agent skills served by the target Storybook configuration'
);
registerSkillsCommand(program, skillsCommand, handleCliCommandFailure);

program.on('command:*', ([invalidCmd]) => {
  let errorMessage = ` Invalid command: ${picocolors.bold(invalidCmd)}.\n See --help for a list of available commands.`;
  const availableCommands = program.commands.map((cmd) => cmd.name());
  const suggestion = availableCommands.find((cmd) => leven(cmd, invalidCmd) < 3);
  if (suggestion) {
    errorMessage += `\n Did you mean ${picocolors.yellow(suggestion)}?`;
  }
  logger.error(errorMessage);
  process.exit(1);
});

program.usage('<command> [options]').version(String(version)).parse(process.argv);
