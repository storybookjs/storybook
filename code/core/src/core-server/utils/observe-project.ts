import { join, relative, resolve } from 'node:path';

import {
  type ConfigGit,
  type ProjectRecord,
  type ProjectRecordDecision,
  type RecordDate,
  type SemVer,
  createFirstSeenRecord,
  findConfigFile,
  formatRecordDate,
  probeConfigGit,
  readProjectRecord,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import { detectRunEnvironment } from 'storybook/internal/telemetry';

/**
 * What a run saw of `storybook.lock` and the config dir. The `projectObservation` field of
 * telemetry events.
 */
export interface ProjectObservation {
  /** The status of the file before this run wrote. */
  record: 'missing' | 'ok' | 'invalid' | 'unreadable' | 'unsupported';
  /** True when this run created the file. */
  created: boolean;
  /**
   * Only when `record` is `ok`. False when the file has no checksum, or one that does not match its
   * content.
   */
  checksumMatch?: boolean;
  projectVersion?: string;
  firstSeen?: ProjectRecord['firstSeen'];
  decisions?: Record<string, Omit<ProjectRecordDecision, 'version'>>;
  /** Left out when the git probe did not run. */
  configGit?: ConfigGit['state'];
  /** Only when `configGit` is `tracked`. */
  configSince?: RecordDate;
  ciProvider?: string;
  agent?: string;
}

const observations = new Map<string, Promise<ProjectObservation | undefined>>();

// Telemetry sends only the fields that this version knows, not unknown fields of a newer writer.
const pickFirstSeen = ({ version, at, configSince }: NonNullable<ProjectRecord['firstSeen']>) => ({
  version,
  at,
  ...(configSince && { configSince }),
});

const observe = async (configDir: string): Promise<ProjectObservation> => {
  const { ci, ciProvider, agent } = detectRunEnvironment();
  const environment = { ...(ciProvider && { ciProvider }), ...(agent && { agent }) };

  const read = await readProjectRecord(configDir);
  if (read.status !== 'missing') {
    const record = read.status === 'ok' ? read.record : undefined;
    return {
      record: read.status,
      created: false,
      ...(read.status === 'ok' && { checksumMatch: read.checksumMatch }),
      ...(record?.projectVersion && { projectVersion: record.projectVersion }),
      ...(record?.firstSeen && { firstSeen: pickFirstSeen(record.firstSeen) }),
      ...(record?.decisions && {
        decisions: Object.fromEntries(
          Object.entries(record.decisions).map(([id, { answer }]) => [id, { answer }])
        ),
      }),
      ...environment,
    };
  }

  // Only a project with no file reads git history: the first run stores the date in the file.
  const git = await probeConfigGit(configDir);
  const observation: ProjectObservation = {
    record: 'missing',
    created: false,
    configGit: git.state,
    ...(git.state === 'tracked' && { configSince: git.since }),
    ...environment,
  };
  // After a timeout git may still know the date, so a later run tries again. A file written now
  // would have no configSince for good, because nothing rewrites firstSeen. In a repo where git
  // always takes longer than the limit, every run probes again and the file never appears.
  if (ci || git.state === 'timeout') {
    return observation;
  }

  const at = formatRecordDate(new Date());
  const configSince =
    git.state === 'tracked' ? git.since : git.state === 'untracked' ? at : undefined;
  const firstSeen = {
    version: versions.storybook as SemVer,
    at,
    ...(configSince && { configSince }),
  };
  if (!(await createFirstSeenRecord(configDir, firstSeen))) {
    return observation;
  }
  logger.info(
    `Storybook created ${relative(process.cwd(), join(configDir, 'storybook.lock'))}. Commit this file. It records the first Storybook version that ran in this project.`
  );
  return { ...observation, created: true, firstSeen };
};

/**
 * Read `storybook.lock` in a config dir and create it when it is missing, for `storybook dev`,
 * `storybook build` and the Vitest plugin. Runs once per config dir in a process, never rejects,
 * and must not be awaited before the command does its work. Resolves to `undefined` without a main
 * config in the config dir, and on an unexpected error.
 *
 * When the git probe times out, it writes nothing, so the next run probes again. Where git always
 * takes longer than the limit, the file never appears, and every `build`, Vitest run and `dev
 * --smoke-test` can wait up to that limit before it exits.
 */
export function observeProject(configDir: string): Promise<ProjectObservation | undefined> {
  const key = resolve(configDir);
  let observation = observations.get(key);
  if (!observation) {
    // Without a main config the command fails, and a file there would be in a dir that is no config dir.
    if (!findConfigFile('main', key)) {
      return Promise.resolve(undefined);
    }
    observation = observe(key).catch((error) => {
      logger.debug(`Could not observe the project: ${String(error)}`);
      return undefined;
    });
    observations.set(key, observation);
  }
  return observation;
}

export const getProjectObservation = (
  configDir: string
): Promise<ProjectObservation | undefined> | undefined => observations.get(resolve(configDir));
