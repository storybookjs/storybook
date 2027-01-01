import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
} from 'node:fs';

import { basename, join } from 'pathe';

import { redactSecrets } from './redact.ts';

// The largest window so far, of 11.0, has 0.65 MB.
export const FILE_LIMIT_BYTES = 4 * 1024 * 1024;

export const planFileNames = (name: string) => ({
  plan: `${name}.md`,
  window: `${name}.window.json`,
  draft: 'draft.json',
});

export const CHECK_FILE = 'check.txt';

const artifactNames = (name: string): string[] => [
  ...Object.values(planFileNames(name)),
  CHECK_FILE,
];

type Read = { bytes: Buffer } | { refusal: string };

const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// Read a file that an agent wrote, or a file of an artifact: a regular file of at most
// FILE_LIMIT_BYTES that holds no credential. The open follows no symlink and waits for no writer.
export const readHandedOver = (file: string, where: string): Read => {
  const name = basename(file);
  let fd: number | undefined;
  try {
    // Windows has no O_NOFOLLOW.
    if (lstatSync(file).isSymbolicLink()) {
      return { refusal: `${name} of ${where} is a symlink.` };
    }
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | constants.O_NONBLOCK);
    const stats = fstatSync(fd);
    if (!stats.isFile()) {
      return { refusal: `${name} of ${where} is not a regular file.` };
    }
    if (stats.size > FILE_LIMIT_BYTES) {
      return {
        refusal: `${name} of ${where} has ${stats.size} bytes, more than the ${FILE_LIMIT_BYTES} a file may have.`,
      };
    }
    // Read no more than the size it had, so a writer that still appends cannot pass the limit.
    const bytes = Buffer.alloc(stats.size);
    let read = 0;
    while (read < stats.size) {
      const got = readSync(fd, bytes, read, stats.size - read, null);
      if (got === 0) {
        return { refusal: `${name} of ${where} got shorter while it was read.` };
      }
      read += got;
    }
    if (readSync(fd, Buffer.alloc(1), 0, 1, null) > 0) {
      return { refusal: `${name} of ${where} got longer while it was read.` };
    }
    const text = bytes.toString('latin1');
    return redactSecrets(text) === text
      ? { bytes }
      : { refusal: `${name} of ${where} holds something with the shape of a credential.` };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') {
      return { refusal: `${capitalized(where)} has no ${name}.` };
    }
    if (code === 'ELOOP') {
      return { refusal: `${name} of ${where} is a symlink.` };
    }
    return { refusal: `${name} of ${where} cannot be read: ${(error as Error).message}` };
  } finally {
    if (fd !== undefined) {
      closeSync(fd);
    }
  }
};

// Read the artifact of a plan run, which has to hold exactly the plan files of the plan's name and
// the output of `check`, or say why it is refused.
export const readArtifact = (
  dir: string,
  name: string
): { files: Record<string, Buffer> } | { refusal: string } => {
  const expected = artifactNames(name);
  let present: string[];
  try {
    present = readdirSync(dir);
  } catch (error) {
    return { refusal: `The artifact cannot be read: ${(error as Error).message}` };
  }
  const other = present.find((name) => !expected.includes(name));
  if (other !== undefined) {
    return {
      refusal: `The artifact holds ${JSON.stringify(other)}, which is not one of ${expected.join(', ')}.`,
    };
  }
  const files: Record<string, Buffer> = {};
  for (const name of expected) {
    const read = readHandedOver(join(dir, name), 'the artifact');
    if ('refusal' in read) {
      return read;
    }
    files[name] = read.bytes;
  }
  return { files };
};
