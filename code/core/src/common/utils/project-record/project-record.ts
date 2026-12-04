import { randomUUID } from 'node:crypto';
// eslint-disable-next-line local-rules/project-writes-through-effects -- storybook.lock is replaced through a temporary file and a rename, which effects cannot stage; callers with a dry run wrap updateProjectRecord in effects.runStep
import { readFile, rename, rm, writeFile } from 'node:fs/promises';

import { logger } from 'storybook/internal/node-logger';

import { join } from 'pathe';
import stripJsonComments from 'strip-json-comments';

export type ProjectRecordAnswer = 'yes' | 'no' | 'unavailable';

export interface ProjectRecordDecision {
  answer: ProjectRecordAnswer;
  version: string;
  /** Left out when `answer` is `unavailable`. */
  by?: 'user' | 'default';
}

/** The content of `storybook.lock` in a config dir. */
export interface ProjectRecord {
  schema: 1;
  /** Exact Storybook version of the last `init` or `upgrade`. */
  projectVersion?: string;
  /** Written one time by a runtime entry point, when no file existed. Never updated. */
  firstSeen?: {
    version: string;
    at: string;
    configSince?: string;
  };
  /** Keys are open strings. Today they are the feature ids of `init`. */
  decisions?: Record<string, ProjectRecordDecision>;
  [unknown: string]: unknown;
}

export type ProjectRecordReadResult =
  | { status: 'missing' }
  | { status: 'ok'; record: ProjectRecord }
  | { status: 'invalid' }
  /** The file exists, but reading it failed, for example with `EACCES`. */
  | { status: 'unreadable' }
  | { status: 'unsupported'; schema: number };

const FILE_NAME = 'storybook.lock';

const HEADER = [
  '// Storybook wrote this file. Commit it. Do not edit it by hand.',
  '// It records which Storybook CLI commands ran on this project.',
  '// If you changed a Storybook version in package.json, do not change this file to match.',
  '// Run `npx storybook@latest upgrade` instead. It migrates the project and updates this file.',
].join('\n');

const ANSWERS: readonly unknown[] = ['yes', 'no', 'unavailable'] satisfies ProjectRecordAnswer[];
const DECIDERS: readonly unknown[] = ['user', 'default'] satisfies ProjectRecordDecision['by'][];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const sanitizeFirstSeen = (value: unknown): ProjectRecord['firstSeen'] => {
  if (!isObject(value) || typeof value.version !== 'string' || typeof value.at !== 'string') {
    return undefined;
  }
  const { configSince, ...rest } = value;
  return {
    ...rest,
    version: value.version,
    at: value.at,
    ...(typeof configSince === 'string' && { configSince }),
  };
};

const sanitizeDecision = (value: unknown): ProjectRecordDecision | undefined => {
  if (!isObject(value) || !ANSWERS.includes(value.answer) || typeof value.version !== 'string') {
    return undefined;
  }
  const { by, ...rest } = value;
  return {
    ...rest,
    answer: value.answer as ProjectRecordAnswer,
    version: value.version,
    ...(DECIDERS.includes(by) && { by: by as ProjectRecordDecision['by'] }),
  };
};

const sanitizeDecisions = (value: unknown): ProjectRecord['decisions'] => {
  if (!isObject(value)) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, decision]) => {
      const sanitized = sanitizeDecision(decision);
      return sanitized ? [[id, sanitized]] : [];
    })
  );
};

// Keeps unknown fields, and drops each known field whose value has the wrong type.
const toRecord = (value: Record<string, unknown>): ProjectRecord => {
  const { schema: _schema, projectVersion, firstSeen, decisions, ...unknownFields } = value;
  return toOrderedRecord({
    ...unknownFields,
    schema: 1,
    projectVersion: typeof projectVersion === 'string' ? projectVersion : undefined,
    firstSeen: sanitizeFirstSeen(firstSeen),
    decisions: sanitizeDecisions(decisions),
  });
};

const toOrderedRecord = ({
  schema,
  projectVersion,
  firstSeen,
  decisions,
  ...unknownFields
}: ProjectRecord): ProjectRecord => {
  const record: ProjectRecord = { schema };
  if (projectVersion !== undefined) {
    record.projectVersion = projectVersion;
  }
  if (firstSeen !== undefined) {
    record.firstSeen = firstSeen;
  }
  if (decisions !== undefined) {
    record.decisions = decisions;
  }
  return Object.assign(record, unknownFields);
};

const serialize = (record: ProjectRecord) =>
  `${HEADER}\n${JSON.stringify(toOrderedRecord(record), null, 2)}\n`;

/** Read `storybook.lock` in a config dir. Never throws. */
export async function readProjectRecord(configDir: string): Promise<ProjectRecordReadResult> {
  let content: string;
  try {
    content = await readFile(join(configDir, FILE_NAME), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { status: 'missing' };
    }
    logger.debug(`Could not read ${FILE_NAME}: ${String(error)}`);
    return { status: 'unreadable' };
  }

  let value: unknown;
  try {
    value = JSON.parse(stripJsonComments(content.replace(/^\uFEFF/, '')));
  } catch {
    return { status: 'invalid' };
  }
  if (!isObject(value) || typeof value.schema !== 'number') {
    return { status: 'invalid' };
  }
  if (value.schema > 1) {
    return { status: 'unsupported', schema: value.schema };
  }
  if (value.schema !== 1) {
    return { status: 'invalid' };
  }
  return { status: 'ok', record: toRecord(value) };
}

/** Get the Storybook version that a project record says the project is set up for. */
export function getKnownVersion(record: ProjectRecord): string | undefined {
  return record.projectVersion ?? record.firstSeen?.version;
}

/**
 * Write `projectVersion` and `decisions` to `storybook.lock` in a config dir, for `init` and
 * `upgrade`. Keeps the other fields and decisions of a valid record, replaces an invalid file, and
 * writes nothing over a file that it can not read or that has a newer schema. Never throws, and resolves to `true` when it wrote
 * the file.
 */
export async function updateProjectRecord(
  configDir: string,
  patch: Pick<ProjectRecord, 'projectVersion' | 'decisions'>
): Promise<boolean> {
  const target = join(configDir, FILE_NAME);
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    const current = await readProjectRecord(configDir);
    if (current.status === 'unreadable' || current.status === 'unsupported') {
      return false;
    }
    const base: ProjectRecord = current.status === 'ok' ? current.record : { schema: 1 };
    const record: ProjectRecord = {
      ...base,
      ...(patch.projectVersion !== undefined && { projectVersion: patch.projectVersion }),
      ...(patch.decisions && { decisions: { ...base.decisions, ...patch.decisions } }),
    };
    await writeFile(temporary, serialize(record), 'utf8');
    await rename(temporary, target);
    return true;
  } catch (error) {
    logger.debug(`Could not write ${FILE_NAME}: ${String(error)}`);
    await rm(temporary, { force: true }).catch(() => {});
    return false;
  }
}
