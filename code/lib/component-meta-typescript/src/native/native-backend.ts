import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { once } from 'storybook/internal/node-logger';

import { dirname, join, resolve } from 'pathe';
import type { API, RawCompilerOptions } from 'typescript-native/sync';

import type { ComponentMetaBackend } from '../component-meta-backend.ts';
import type { NativeCommandLine, NativeProject } from './native-project.ts';
import {
  type NativeDocgenTypeScript,
  type NativeTypeScriptModules,
  createNativeDocgenTypeScript,
} from './native-typescript.ts';
import { type ProgramSource, TsconfigProgramSource } from './program-source.ts';

type NativeProjectClass<Project extends NativeProject> = new (
  api: API,
  typescript: NativeDocgenTypeScript,
  commandLine: NativeCommandLine,
  configFileName: string | undefined,
  getCommandLine?: () => NativeCommandLine,
  programSource?: ProgramSource
) => Project;

export interface ContentMapperOptions {
  packageDir: string;
  compilerOptionOverrides?: RawCompilerOptions;
}

export function createNativeBackend<Project extends NativeProject>(
  modules: NativeTypeScriptModules,
  ProjectClass: NativeProjectClass<Project>,
  inferredOptions: RawCompilerOptions,
  contentMappers?: ContentMapperOptions
): ComponentMetaBackend<Project, NativeCommandLine> {
  const api = new modules.sync.API({ cwd: process.cwd(), runExternalCode: !!contentMappers });
  const typescript = createNativeDocgenTypeScript(modules, api);
  return {
    fileSystem: typescript,
    factory: {
      parseCommandLine: (tsconfig) => {
        const { fileNames, options, projectReferences } = api.parseConfigFile(tsconfig);
        return {
          fileNames: contentMappers
            ? (listMappedFileNames(contentMappers.packageDir, tsconfig) ?? [...fileNames])
            : [...fileNames],
          options: options as RawCompilerOptions,
          projectReferences,
        };
      },
      createConfiguredProject: (commandLine, tsconfig, getCommandLine) =>
        new ProjectClass(
          api,
          typescript,
          commandLine,
          tsconfig,
          getCommandLine,
          contentMappers &&
            new TsconfigProgramSource(tsconfig, contentMappers.compilerOptionOverrides)
        ),
      createInferredProject: () =>
        new ProjectClass(api, typescript, { fileNames: [], options: inferredOptions }, undefined),
      dispose: () => api.close(),
    },
  };
}

export function findCompilerCli(packageDir: string): string {
  const { bin } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as {
    bin?: { tsc?: string; tsrs?: string };
  };
  const cli = bin?.tsc ?? bin?.tsrs;
  if (!cli) {
    throw new Error(`The package at ${packageDir} has no \`tsc\` or \`tsrs\` command`);
  }
  return join(packageDir, cli);
}

// The files `tsconfig` includes, with those of the extensions its content mappers add. The API's
// `parseConfigFile` leaves those out, and the compiler's `--showConfig` lists them without building a
// program.
// It normally takes well under a second; the timeout keeps a mapper that hangs from blocking docgen.
const SHOW_CONFIG_TIMEOUT_MS = 30_000;

function listMappedFileNames(packageDir: string, tsconfig: string): string[] | undefined {
  try {
    const output = execFileSync(
      process.execPath,
      [findCompilerCli(packageDir), '-p', tsconfig, '--showConfig', '--runExternalCode'],
      {
        encoding: 'utf8',
        maxBuffer: Infinity,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: SHOW_CONFIG_TIMEOUT_MS,
      }
    );
    const { files = [] } = JSON.parse(output) as { files?: string[] };
    return files.map((file) => resolve(dirname(tsconfig), file));
  } catch (error) {
    // `tsc` prints its diagnostics, such as an option TypeScript 7 removed, to stdout.
    const { code, stdout, stderr } = error as { code?: string; stdout?: string; stderr?: string };
    const reason =
      code === 'ETIMEDOUT'
        ? `\`--showConfig\` did not finish in ${SHOW_CONFIG_TIMEOUT_MS / 1000} seconds`
        : stdout || stderr || error;
    once.warn(
      `TypeScript could not read ${tsconfig}, so Storybook reads its files without its content mappers:\n${reason}`
    );
    return undefined;
  }
}
