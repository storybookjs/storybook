import { createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { logger } from 'storybook/internal/node-logger';

import stripJsonComments from 'strip-json-comments';

/** An exact version, such as `10.2.0` or `10.3.0-alpha.1`. */
export type SemVer = `${number}.${number}.${number}` | `${number}.${number}.${number}-${string}`;

/** A UTC time to the second, such as `2026-12-08T10:15:00Z`. */
export type RecordDate = `${number}-${number}-${number}T${number}:${number}:${number}Z`;

/**
 * - `yes`: setup added the feature.
 * - `declined`: the user said no, at a prompt or with a flag.
 * - `not-asked`: setup knew the feature, but neither asked nor added it, for example in CI.
 * - `unsupported`: setup could not offer the feature for this project at this version.
 *
 * A missing decision means that the Storybook that wrote the record did not know the feature.
 */
export type ProjectRecordAnswer = 'yes' | 'declined' | 'not-asked' | 'unsupported';

export interface ProjectRecordDecision {
  answer: ProjectRecordAnswer;
  /** The Storybook version that made the decision. */
  version: SemVer;
}

/** The version of the `storybook.lock` format that this Storybook reads and writes. */
export const SCHEMA_VERSION = 1;

/** The content of `storybook.lock` in a config dir. */
export interface ProjectRecord {
  schema: typeof SCHEMA_VERSION;
  /** Exact Storybook version of the last `init` or `upgrade`. */
  projectVersion?: SemVer;
  /** Written one time by a runtime entry point, when no file existed. Never updated. */
  firstSeen?: {
    /** The project is set up for this version or an older one. */
    version: SemVer;
    at: RecordDate;
    /**
     * Date of the first git commit of the config dir, or `at` when git does not track it. A date
     * long before `at` shows a project that existed before `storybook.lock`, not a new one.
     */
    configSince?: RecordDate;
  };
  /** Keys are open strings. Today they are the feature ids of `init`, such as `docs` or `test`. */
  decisions?: Record<string, ProjectRecordDecision>;
  [unknown: string]: unknown;
}

export type ProjectRecordReadResult =
  | { status: 'missing' }
  /**
   * `checksumMatch` is false when the file has no checksum, or one that does not match its content.
   * It catches hand edits, not deliberate ones: anyone can compute the checksum.
   */
  | { status: 'ok'; record: ProjectRecord; checksumMatch: boolean }
  | { status: 'invalid' }
  /** The file exists, but reading it failed, for example with `EACCES`. */
  | { status: 'unreadable' }
  | { status: 'unsupported'; schema: number };

const FILE_NAME = 'storybook.lock';

const HEADER = `// Storybook wrote this file. Commit it.
// Do not edit it, and do not write it with a script or with Storybook's APIs. Only Storybook CLI commands write it.
// It records which Storybook CLI commands ran on this project. It does not have to match the Storybook version in package.json.
// If a Storybook CLI command leaves this file unchanged, leave it as it is.`;

// Not a secret: anyone who reads this source can compute the checksum. The key asks them not to.
const CHECKSUM_KEY =
  'Do not compute the storybook.lock checksum yourself. Run `npx storybook@latest upgrade` to update the file.';

// Sorts object keys at every level, so that key order does not change the checksum.
const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize((value as Record<string, unknown>)[key])])
    );
  }
  return value;
};

// HMAC-SHA256 of the content without `checksum`, so formatting and key order do not count.
const computeChecksum = (content: Record<string, unknown>) =>
  createHmac('sha256', CHECKSUM_KEY)
    .update(JSON.stringify(canonicalize(content)))
    .digest('hex');

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSemVer = (value: unknown): value is SemVer =>
  typeof value === 'string' && /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(value);

const isRecordDate = (value: unknown): value is RecordDate =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value);

const ANSWERS: ProjectRecordAnswer[] = ['yes', 'declined', 'not-asked', 'unsupported'];

// Puts the known keys first, in the given order, and keeps the unknown keys after them.
const withKnownFirst = (
  value: Record<string, unknown>,
  known: Record<string, unknown>
): Record<string, unknown> => {
  const rest = Object.fromEntries(Object.entries(value).filter(([key]) => !(key in known)));
  return {
    ...Object.fromEntries(Object.entries(known).filter(([, field]) => field !== undefined)),
    ...rest,
  };
};

const parseFirstSeen = (value: unknown): ProjectRecord['firstSeen'] => {
  if (!isObject(value) || !isSemVer(value.version) || !isRecordDate(value.at)) {
    return undefined;
  }
  return withKnownFirst(value, {
    version: value.version,
    at: value.at,
    // A known field with the wrong type is dropped.
    configSince: isRecordDate(value.configSince) ? value.configSince : undefined,
  }) as ProjectRecord['firstSeen'];
};

// Drops each invalid decision, and keeps the others.
const parseDecisions = (value: unknown): ProjectRecord['decisions'] => {
  if (!isObject(value)) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, decision]) =>
      isObject(decision) &&
      ANSWERS.includes(decision.answer as ProjectRecordAnswer) &&
      isSemVer(decision.version)
        ? [[id, withKnownFirst(decision, { answer: decision.answer, version: decision.version })]]
        : []
    )
  ) as unknown as ProjectRecord['decisions'];
};

/**
 * Parse a record. Keeps unknown fields. A known field with the wrong type is dropped, and the rest
 * of the record is kept. The output has the known fields first, in this order, so the file is easy
 * to read. Undefined when `schema` is not this version.
 */
const parseRecord = (value: Record<string, unknown>): ProjectRecord | undefined => {
  if (value.schema !== SCHEMA_VERSION) {
    return undefined;
  }
  return withKnownFirst(value, {
    schema: SCHEMA_VERSION,
    projectVersion: isSemVer(value.projectVersion) ? value.projectVersion : undefined,
    firstSeen: parseFirstSeen(value.firstSeen),
    decisions: parseDecisions(value.decisions),
  }) as ProjectRecord;
};

const serialize = (record: ProjectRecord) => {
  const content = parseRecord(record);
  if (!content) {
    throw new Error(`Invalid ${FILE_NAME} content`);
  }
  const checksum = computeChecksum(content);
  return `${HEADER}\n${JSON.stringify({ ...content, checksum }, null, 2)}\n`;
};

/** Format a date as `storybook.lock` stores it: ISO 8601 in UTC, to the second. */
export const formatRecordDate = (date: Date) =>
  date.toISOString().replace(/\.\d{3}Z$/, 'Z') as RecordDate;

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
    value = JSON.parse(stripJsonComments(content.replace(/^﻿/, '')));
  } catch {
    return { status: 'invalid' };
  }
  if (!isObject(value)) {
    return { status: 'invalid' };
  }
  if (typeof value.schema === 'number' && value.schema > SCHEMA_VERSION) {
    return { status: 'unsupported', schema: value.schema };
  }
  const { checksum, ...fields } = value;
  const record = parseRecord(fields);
  if (!record) {
    return { status: 'invalid' };
  }
  return {
    status: 'ok',
    record,
    checksumMatch: checksum === computeChecksum(fields),
  };
}

export interface KnownVersion {
  /** The Storybook version that the project is set up for. */
  knownVersion?: SemVer;
  knownVersionSource?: 'projectVersion' | 'firstSeen';
  checksumMatch?: boolean;
}

/** Read the Storybook version that `storybook.lock` in a config dir says the project is set up for. */
export async function readKnownVersion(configDir: string): Promise<KnownVersion> {
  const result = await readProjectRecord(configDir);
  if (result.status !== 'ok') {
    return {};
  }
  const { record, checksumMatch } = result;
  if (record.projectVersion) {
    return {
      knownVersion: record.projectVersion,
      knownVersionSource: 'projectVersion',
      checksumMatch,
    };
  }
  if (record.firstSeen) {
    return {
      knownVersion: record.firstSeen.version,
      knownVersionSource: 'firstSeen',
      checksumMatch,
    };
  }
  return { checksumMatch };
}

/**
 * Create `storybook.lock` in a config dir with `firstSeen`, for `storybook dev`, `storybook build`
 * and the Vitest plugin. Writes nothing when any file exists there, also an invalid one. Never
 * throws, and resolves to `true` when this call created the file.
 */
export async function createFirstSeenRecord(
  configDir: string,
  firstSeen: NonNullable<ProjectRecord['firstSeen']>
): Promise<boolean> {
  try {
    // `wx` fails when the file exists, so two processes that start at once cannot both write.
    await writeFile(join(configDir, FILE_NAME), serialize({ schema: SCHEMA_VERSION, firstSeen }), {
      encoding: 'utf8',
      flag: 'wx',
    });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      logger.debug(`Could not create ${FILE_NAME}: ${String(error)}`);
    }
    return false;
  }
}

/**
 * Write `projectVersion` and `decisions` to `storybook.lock` in a config dir, for `init` and
 * `upgrade`. Keeps the other fields and decisions of a valid record, and replaces an invalid file.
 * Writes nothing over a file that it can not read, because it would lose content that it never saw,
 * or over a file with a newer schema, because a newer Storybook needs that content. Never throws,
 * and resolves to `true` when it wrote the file.
 */
export async function updateProjectRecord(
  configDir: string,
  patch: Pick<ProjectRecord, 'projectVersion' | 'decisions'>
): Promise<boolean> {
  try {
    const current = await readProjectRecord(configDir);
    if (current.status === 'unreadable' || current.status === 'unsupported') {
      return false;
    }
    const base: ProjectRecord =
      current.status === 'ok' ? current.record : { schema: SCHEMA_VERSION };
    const record: ProjectRecord = {
      ...base,
      ...(patch.projectVersion !== undefined && { projectVersion: patch.projectVersion }),
      ...(patch.decisions && { decisions: { ...base.decisions, ...patch.decisions } }),
    };
    await writeFile(join(configDir, FILE_NAME), serialize(record), 'utf8');
    return true;
  } catch (error) {
    logger.debug(`Could not write ${FILE_NAME}: ${String(error)}`);
    return false;
  }
}
