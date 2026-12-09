import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  writeSync,
} from 'node:fs';

// The evidence directory is mounted into the sandbox, so a file in it can be a symlink to a file of
// the host, or a FIFO that would hold the open or the read until the other end opens it. Windows
// ignores O_NOFOLLOW, so the lstat must carry the refusal there; only on Windows can the entry
// appear between the two checks.
const OPEN_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;

// An entry the open must not go through: a symlink, a FIFO, anything but a regular file. A missing
// file is not an entry: throwIfNoEntry lets it pass so the open creates it (write) or reports it
// missing (read), while any other lstat error throws into the caller's try.
const notARegularFile = (file: string): boolean => {
  const stats = lstatSync(file, { throwIfNoEntry: false });
  return stats !== undefined && !stats.isFile();
};

// Write a file that the sandbox can reach. Never throws: a refused write is reported, and the run
// goes on without it.
export const writeEvidence = (
  file: string,
  text: string,
  how: 'append' | 'replace',
  refused: (line: string) => void
): void => {
  let fd: number | undefined;
  try {
    // Refuses before the open what the flags cannot refuse on Windows (symlinks, FIFOs).
    if (notARegularFile(file)) {
      throw new Error('it is not a regular file');
    }
    fd = openSync(file, OPEN_FLAGS | (how === 'append' ? constants.O_APPEND : constants.O_TRUNC));
    // Refuses what the open itself returned, on platforms where the flags work.
    if (!fstatSync(fd).isFile()) {
      throw new Error('it is not a regular file');
    }
    writeSync(fd, text);
  } catch (error) {
    refused(
      `The runner did not write ${file}: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    if (fd !== undefined) {
      closeSync(fd);
    }
  }
};

// Read a file that the sandbox can reach, or nothing when it is missing or not a regular file.
export const readEvidence = (file: string): string | undefined => {
  let fd: number | undefined;
  try {
    if (notARegularFile(file)) {
      return undefined;
    }
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    return fstatSync(fd).isFile() ? readFileSync(fd, 'utf8') : undefined;
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) {
      closeSync(fd);
    }
  }
};
