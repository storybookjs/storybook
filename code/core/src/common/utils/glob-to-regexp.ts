import * as pico from 'picomatch';
import { convertPathToPattern } from 'tinyglobby';

export function globToRegexp(glob: string, directory?: string) {
  if (directory) {
    glob = `${convertPathToPattern(directory)}/${glob}`;
  }

  const regex = pico.makeRe(glob, {
    fastpaths: false,
    noglobstar: false,
    bash: false,
    // picomatch applies the platform default only in its default export, not in makeRe, and
    // webpack tests the include pattern against a native path.
    windows: process.platform === 'win32',
  });

  if (!regex.source.startsWith('^')) {
    throw new Error(`Invalid glob: >> ${glob} >> ${regex}`);
  }

  if (!glob.startsWith('./')) {
    return regex;
  }

  // makeRe is sort of funny. If you pass it a directory starting with `./` it
  // creates a matcher that expects files with no prefix (e.g. `src/file.js`)
  // but if you pass it a directory that starts with `../` it expects files that
  // start with `../`. Let's make it consistent.
  // Globs starting `**` need special treatment due to the regex they
  // produce, specifically a negative look-ahead
  return new RegExp(
    ['^\\.', glob.startsWith('./**') ? '' : '[\\\\/]', regex.source.substring(1)].join('')
  );
}
