import { createHmac, randomUUID } from 'node:crypto';
// eslint-disable-next-line local-rules/project-writes-through-effects -- storybook.lock is replaced through a temporary file and a rename, which effects cannot stage; callers with a dry run wrap updateProjectRecord in effects.runStep
import { readFile, rename, rm, writeFile } from 'node:fs/promises';

import { logger } from 'storybook/internal/node-logger';

import { join } from 'pathe';
import stripJsonComments from 'strip-json-comments';
import * as v from 'valibot';

/** An exact version, such as `10.2.0` or `10.3.0-alpha.1`. */
export type SemVer = `${number}.${number}.${number}` | `${number}.${number}.${number}-${string}`;

/** A UTC time to the second, such as `2026-12-08T10:15:00Z`. */
export type RecordDate = `${number}-${number}-${number}T${number}:${number}:${number}Z`;

/**
 * - `yes`: setup added the feature.
 * - `declined`: the user said no, at a prompt or with a flag.
 * - `not-asked`: setup neither asked nor added the feature.
 * - `unsupported`: setup could not offer the feature for this project at this version.
 */
export type ProjectRecordAnswer = 'yes' | 'declined' | 'not-asked' | 'unsupported';

export interface ProjectRecordDecision {
  answer: ProjectRecordAnswer;
  /** The Storybook version that made the decision. */
  version: SemVer;
}

/** The content of `storybook.lock` in a config dir. */
export interface ProjectRecord {
  schema: 1;
  /** Exact Storybook version of the last `init` or `upgrade`. */
  projectVersion?: SemVer;
  /** Written one time by a runtime entry point, when no file existed. Never updated. */
  firstSeen?: {
    version: SemVer;
    at: RecordDate;
    /** Date of the first git commit of the config dir, or `at` when git does not track it. */
    configSince?: RecordDate;
  };
  /** Keys are open strings. Today they are the feature ids of `init`, such as `docs` or `test`. */
  decisions?: Record<string, ProjectRecordDecision>;
  [unknown: string]: unknown;
}

export type ProjectRecordReadResult =
  | { status: 'missing' }
  /** `checksumMatch` is false when the file has no checksum, or one that does not match its content. */
  | { status: 'ok'; record: ProjectRecord; checksumMatch: boolean }
  | { status: 'invalid' }
  /** The file exists, but reading it failed, for example with `EACCES`. */
  | { status: 'unreadable' }
  | { status: 'unsupported'; schema: number };

const FILE_NAME = 'storybook.lock';

const HEADER = `// Storybook wrote this file. Commit it. Do not edit it by hand.
// It records which Storybook CLI commands ran on this project.
// If you changed a Storybook version in package.json, do not change this file to match.
// Run \`npx storybook@latest upgrade\` instead. It migrates the project and updates this file.`;

// Not a secret: anyone who reads this source can compute the checksum. The key asks them not to.
const CHECKSUM_KEY =
  'Do not compute the storybook.lock checksum yourself. Run `npx storybook@latest upgrade` to update the file.';

/** Sorts object keys at every level, so that key order does not change the checksum. */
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

/** HMAC-SHA256 of the content without `checksum`, so formatting and key order do not count. */
const computeChecksum = (content: Record<string, unknown>) =>
  createHmac('sha256', CHECKSUM_KEY)
    .update(JSON.stringify(canonicalize(content)))
    .digest('hex');

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SemVerSchema = v.custom<SemVer>(
  (value) => typeof value === 'string' && /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(value)
);

const RecordDateSchema = v.custom<RecordDate>(
  (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
);

/** A known field with the wrong type is dropped, and the rest of the record is kept. */
const field = <TSchema extends v.GenericSchema>(schema: TSchema) =>
  v.fallback(v.optional(schema), undefined);

const DecisionSchema = v.looseObject({
  answer: v.picklist(['yes', 'declined', 'not-asked', 'unsupported']),
  version: SemVerSchema,
}) satisfies v.GenericSchema<unknown, ProjectRecordDecision>;

// Drops each invalid decision, and keeps the others.
const DecisionsSchema = v.pipe(
  v.record(v.string(), v.unknown()),
  v.transform((decisions) =>
    Object.fromEntries(
      Object.entries(decisions).flatMap(([id, decision]) => {
        const result = v.safeParse(DecisionSchema, decision);
        return result.success ? [[id, result.output]] : [];
      })
    )
  )
);

// Keeps unknown fields. The output has the known fields first, in this order, so the file is easy to read.
const ProjectRecordSchema = v.looseObject({
  schema: v.literal(1),
  projectVersion: field(SemVerSchema),
  firstSeen: field(
    v.looseObject({
      version: SemVerSchema,
      at: RecordDateSchema,
      configSince: field(RecordDateSchema),
    })
  ),
  decisions: field(DecisionsSchema),
}) satisfies v.GenericSchema<unknown, ProjectRecord>;

const serialize = (record: ProjectRecord) => {
  const content = v.parse(ProjectRecordSchema, record);
  const checksum = computeChecksum(content);
  return `${HEADER}\n${JSON.stringify({ ...content, checksum }, null, 2)}\n`;
};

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
  const { checksum, ...fields } = value;
  return {
    status: 'ok',
    record: v.parse(ProjectRecordSchema, fields),
    checksumMatch: checksum === computeChecksum(fields),
  };
}

/** Get the Storybook version that a project record says the project is set up for. */
export function getKnownVersion(record: ProjectRecord): string | undefined {
  return record.projectVersion ?? record.firstSeen?.version;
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
    // A rename replaces the file in one step, so an interrupted write never leaves half a file.
    await writeFile(temporary, serialize(record), 'utf8');
    await rename(temporary, target);
    return true;
  } catch (error) {
    logger.debug(`Could not write ${FILE_NAME}: ${String(error)}`);
    await rm(temporary, { force: true }).catch(() => {});
    return false;
  }
}
