import { closeSync, constants, fstatSync, openSync, readFileSync, writeSync } from 'node:fs';

// The evidence directory is mounted into the sandbox, so a file in it can be a symlink to a file of
// the host, or a FIFO that would hold the open or the read until the other end opens it. The open
// follows neither.
const OPEN_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;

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
    fd = openSync(file, OPEN_FLAGS | (how === 'append' ? constants.O_APPEND : constants.O_TRUNC));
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
