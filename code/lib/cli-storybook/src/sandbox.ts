import { existsSync } from 'node:fs';
// eslint-disable-next-line local-rules/project-writes-through-effects -- manages the sandbox directory it creates, not the project
import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import { PackageManagerName } from 'storybook/internal/common';
import {
  JsPackageManagerFactory,
  isCI,
  optionalEnvToBoolean,
  versions,
} from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';

import { sync as spawnSync } from 'cross-spawn';
import { join } from 'pathe';
import picocolors from 'picocolors';
import invariant from 'tiny-invariant';
import { dedent } from 'ts-dedent';
import { isLessThan, isPrerelease } from 'verkit';

import type { Template, TemplateKey } from './sandbox-templates.ts';
import { allTemplates as TEMPLATES } from './sandbox-templates.ts';

interface SandboxOptions {
  filterValue?: string;
  output?: string;
  branch?: string;
  init?: boolean;
  packageManager: PackageManagerName;
}
type Choice = keyof typeof TEMPLATES;

const toChoices = (c: Choice) => ({ label: TEMPLATES[c].name, value: c });

// The package manager to print commands for: the one init ran with, or else the one the downloaded
// sandbox pins. The sandboxes repository holds both pnpm and Yarn sandboxes.
export async function getSandboxPackageManager(
  directory: string,
  { initiated, force }: { initiated: boolean; force?: PackageManagerName }
): Promise<string> {
  if (initiated) {
    return JsPackageManagerFactory.getPackageManager({ force }, directory).getCommandName();
  }

  try {
    const { packageManager } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf-8'));
    return (
      ['pnpm', 'yarn', 'bun'].find(
        (name) => typeof packageManager === 'string' && packageManager.startsWith(`${name}@`)
      ) ?? 'npm'
    );
  } catch {
    return 'npm';
  }
}

export const sandbox = async ({
  output: outputDirectory,
  filterValue,
  init,
  ...options
}: SandboxOptions) => {
  // Either get a direct match when users pass a template id, or filter through all templates
  let selectedConfig: Template | undefined = TEMPLATES[filterValue as TemplateKey];
  let templateId: Choice | null = selectedConfig ? (filterValue as TemplateKey) : null;

  // Always use npm to fetch versions, as other package manager commands may fail when running in
  // non-project directories (e.g. parent sandbox directory). We just need to use npm info for this use case.
  const packageManager = JsPackageManagerFactory.getPackageManager({
    force: PackageManagerName.NPM,
  });
  const latestVersion = (await packageManager.latestVersion('storybook'))!;
  const nextVersion = (await packageManager.latestVersion('storybook@next')) ?? '0.0.0';
  const currentVersion = versions.storybook;
  const isCurrentPrerelease = isPrerelease(currentVersion);
  const isOutdated = isLessThan(currentVersion, isCurrentPrerelease ? nextVersion : latestVersion);

  const downloadType = !isOutdated && init ? 'after-storybook' : 'before-storybook';
  const branch = isCurrentPrerelease ? 'next' : 'main';

  const messages = {
    welcome: `Creating a Storybook ${picocolors.bold(currentVersion)} sandbox..`,
    notLatest: picocolors.red(dedent`
      This version is behind the latest release, which is: ${picocolors.bold(latestVersion)}!
      You likely ran the init command through npx, which can use a locally cached version, to get the latest please run:
      ${picocolors.bold('npx storybook@latest sandbox')}
      
      You may want to CTRL+C to stop, and run with the latest version instead.
    `),
    longInitTime: picocolors.yellow(
      'The creation of the sandbox will take longer, because we will need to run init.'
    ),
    prerelease: picocolors.yellow('This is a pre-release version.'),
  };

  logger.logBox(
    [messages.welcome]
      .concat(isOutdated && !isCurrentPrerelease ? [messages.notLatest] : [])
      .concat(init && (isOutdated || isCurrentPrerelease) ? [messages.longInitTime] : [])
      .concat(isCurrentPrerelease ? [messages.prerelease] : [])
      .join('\n'),
    {
      rounded: true,
    }
  );

  if (!selectedConfig) {
    const filterRegex = new RegExp(`^${filterValue || ''}`, 'i');

    const keys = Object.keys(TEMPLATES) as Choice[];
    // get value from template and reduce through TEMPLATES to filter out the correct template
    const choices = keys.reduce<Choice[]>((acc, group) => {
      const current = TEMPLATES[group];

      if (!filterValue) {
        acc.push(group);
        return acc;
      }

      if (
        current.name.match(filterRegex) ||
        group.match(filterRegex) ||
        current.expected.builder.match(filterRegex) ||
        current.expected.framework.match(filterRegex) ||
        current.expected.renderer.match(filterRegex)
      ) {
        acc.push(group);
        return acc;
      }

      return acc;
    }, []);

    if (choices.length === 0) {
      logger.logBox(
        dedent`
            🔎 You filtered out all templates. 🔍

            After filtering all the templates with "${picocolors.yellow(
              filterValue
            )}", we found no results. Please try again with a different filter.

            Available templates:
            ${keys.map((key) => picocolors.blue(`- ${key}`)).join('\n')}
            `.trim(),
        { borderStyle: 'round', padding: 1, borderColor: '#F1618C' } as any
      );
      process.exit(1);
    }

    if (choices.length === 1) {
      [templateId] = choices;
    } else {
      logger.logBox(
        dedent`
            🤗 Welcome to ${picocolors.yellow('sb sandbox')}! 🤗

            Create a ${picocolors.green('new project')} to minimally reproduce Storybook issues.

            1. select an environment that most closely matches your project setup.
            2. select a location for the reproduction, outside of your project.

            After the reproduction is ready, we'll guide you through the next steps.
            `.trim(),
        { borderStyle: 'round', padding: 1, borderColor: '#F1618C' } as any
      );

      templateId = await promptSelectedTemplate(choices);
    }

    const hasSelectedTemplate = !!(templateId ?? null);
    if (!hasSelectedTemplate) {
      logger.error('Somehow we got no templates. Please rerun this command!');
      return;
    }

    selectedConfig = templateId ? TEMPLATES[templateId] : undefined;

    if (!selectedConfig) {
      // eslint-disable-next-line local-rules/no-uncategorized-errors
      throw new Error('🚨 Sandbox: please specify a valid template type');
    }
  }

  let selectedDirectory = outputDirectory;
  const outputDirectoryName = outputDirectory || templateId;
  if (selectedDirectory && existsSync(`${selectedDirectory}`)) {
    logger.log(`⚠️  ${selectedDirectory} already exists! Overwriting...`);
    await rm(selectedDirectory, { recursive: true, force: true });
  }

  if (!selectedDirectory) {
    const directory = await prompt.text(
      {
        message: 'Enter the output directory',
        initialValue: outputDirectoryName ?? undefined,
        validate: (directoryName) =>
          directoryName && existsSync(directoryName)
            ? `${directoryName} already exists. Please choose another name.`
            : undefined,
      },
      {
        onCancel: () => {
          logger.log('Command cancelled by the user. Exiting...');
          process.exit(1);
        },
      }
    );
    selectedDirectory = directory;
  }
  invariant(selectedDirectory);

  try {
    const templateDestination = isAbsolute(selectedDirectory)
      ? selectedDirectory
      : join(process.cwd(), selectedDirectory);

    logger.log(`🏃 Adding ${selectedConfig.name} into ${templateDestination}`);

    logger.log(`📦 Downloading sandbox template (${picocolors.bold(downloadType)})...`);
    try {
      // Download the sandbox based on subfolder "after-storybook" and selected branch
      const gitPath = `storybookjs/sandboxes/tree/${branch}/${templateId}/${downloadType}`;
      // create `templateDestination` first
      await mkdir(templateDestination, { recursive: true });
      spawnSync('npx', ['gitpick@4.12.4', gitPath, templateDestination, '-o'], {
        stdio: 'inherit',
      });
      // throw an error if templateDestination is an empty directory
      if ((await readdir(templateDestination)).length === 0) {
        const selected = picocolors.yellow(templateId);
        throw new Error(dedent`
          Template downloaded from ${picocolors.blue(gitPath)} is empty.
          Are you use it exists? Or did you want to set ${selected} to inDevelopment first?
        `);
      }

      // when user wanted an sandbox that has been initiated, but force-downloaded the before-storybook directory
      // then we need to initiate the sandbox
      // this is to ensure we DO get the latest version of the template (output of the generator), but we initialize using the version of storybook that the CLI is.
      // we warned the user about the fact they are running an old version of storybook
      // we warned the user the sandbox step would take longer
      if (downloadType === 'before-storybook' && init) {
        const before = process.cwd();
        process.chdir(templateDestination);
        // we run doInitiate, instead of initiate, to avoid sending this init event to telemetry, because it's not a real world project
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore-error (no types for this)
        const { initiate } = await import('create-storybook');
        await initiate({
          dev: isCI() && !optionalEnvToBoolean(process.env.IN_STORYBOOK_SANDBOX),
          ...options,
          ...(selectedConfig.initOptions || {}),
          features: ['docs', 'test'],
        });
        process.chdir(before);
      }
    } catch (err) {
      logger.error(`🚨 Failed to download sandbox template: ${String(err)}`);
      throw err;
    }

    const sandboxPackageManager =
      init &&
      (await getSandboxPackageManager(templateDestination, {
        initiated: downloadType === 'before-storybook',
        force: options.packageManager,
      }));
    const initMessage = sandboxPackageManager
      ? picocolors.yellow(dedent`
          ${sandboxPackageManager} install
          ${sandboxPackageManager} run storybook
        `)
      : `Recreate your setup, then ${picocolors.yellow(`npx storybook@latest init`)}`;

    logger.logBox(
      dedent`
        🎉 Your Storybook reproduction project is ready to use! 🎉

        ${picocolors.yellow(`cd ${selectedDirectory}`)}
        ${initMessage}

        Once you've recreated the problem you're experiencing, please:

        1. Document any additional steps in ${picocolors.cyan('README.md')}
        2. Publish the repository to github
        3. Link to the repro repository in your issue

        Having a clean repro helps us solve your issue faster! 🙏
      `.trim(),
      { rounded: true }
    );
  } catch (error) {
    logger.error('🚨 Failed to create sandbox');
    throw error;
  }
};

async function promptSelectedTemplate(choices: Choice[]): Promise<Choice | null> {
  // using any here as the types are too strict
  const selected = await prompt.select<any>({
    message: 'Select a template',
    options: choices.map(toChoices),
  });
  return selected as Choice;
}
