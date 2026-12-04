import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

import { join } from 'pathe';

const REDACTED = '[redacted]';

// Credential shapes a run could leak through agent prose or a log: provider keys, GitHub tokens,
// and HTTP auth headers. Actions masks only the exact secret value, so encoded forms need this.
const SECRET_PATTERNS = [
  /(?<![\w-])sk-ant-[\w-]{10,}/g,
  /(?<![\w-])sk-(?:proj-)?[\w-]{20,}/g,
  /github_pat_\w{20,}/g,
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /(authorization:\s*basic\s+)\S+/gi,
  /(bearer\s+)[\w.~+/=-]{20,}/gi,
];

const BASE64_RUN = /[A-Za-z0-9+/]{40,}={0,2}/g;

const decodesToSecret = (run: string): boolean => {
  const decoded = Buffer.from(run, 'base64').toString('utf8');
  return (
    decoded.startsWith('x-access-token:') ||
    SECRET_PATTERNS.some((pattern) => new RegExp(pattern.source, pattern.flags).test(decoded))
  );
};

// A coloured word diff puts colour codes in the middle of a word, and so of a credential.
const ANSI_ESCAPE = /\x1b\[[0-?]*[ -/]*[@-~]/g;

const spansIn = (text: string): [number, number][] => [
  ...SECRET_PATTERNS.flatMap((pattern) =>
    [...text.matchAll(pattern)].map(({ index, 0: match, 1: prefix = '' }): [number, number] => [
      index + prefix.length,
      index + match.length,
    ])
  ),
  ...[...text.matchAll(BASE64_RUN)]
    .filter(([run]) => decodesToSecret(run))
    .map(({ index, 0: run }): [number, number] => [index, index + run.length]),
];

export const redactSecrets = (text: string): string => {
  const visible = text.replace(ANSI_ESCAPE, '');
  // Where each colour code sat in `visible`, and how many characters of `text` lie before it.
  const escapes: { at: number; before: number }[] = [];
  let removed = 0;
  for (const { index, 0: escape } of text.matchAll(ANSI_ESCAPE)) {
    removed += escape.length;
    escapes.push({ at: index + escape.length - removed, before: removed });
  }
  // The loop below asks for positions in increasing order only, so the colour codes before a
  // position are found by moving forward, never by searching from the start.
  let passed = 0;
  const inText = (at: number) => {
    while (passed < escapes.length && escapes[passed]!.at <= at) {
      passed += 1;
    }
    return at + (escapes[passed - 1]?.before ?? 0);
  };
  let redacted = '';
  let done = 0;
  let visibleDone = 0;
  for (const [start, end] of spansIn(visible).sort(([a], [b]) => a - b)) {
    if (end <= visibleDone) {
      continue;
    }
    // A span that starts inside the one before only extends it.
    if (start >= visibleDone) {
      const from = inText(start);
      redacted += from > done || done === 0 ? `${text.slice(done, from)}${REDACTED}` : '';
    }
    done = inText(end - 1) + 1;
    visibleDone = end;
  }
  return `${redacted}${text.slice(done)}`;
};

// Every byte is a character in latin1 and back, so redacting a file of any bytes keeps every byte
// outside a credential.
const redactedFile = (path: string): { before: string; after: string } => {
  const before = readFileSync(path, 'latin1');
  return { before, after: redactSecrets(before) };
};

export const copyRedacted = (source: string, target: string): void => {
  writeFileSync(target, redactedFile(source).after, 'latin1');
};

// Redact every regular file under `dir` in place, writing back only the files that held a
// credential; symlinks are left alone.
export const redactTree = (dir: string): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      redactTree(path);
    } else if (entry.isFile()) {
      const { before, after } = redactedFile(path);
      if (after !== before) {
        writeFileSync(path, after, 'latin1');
      }
    }
  }
};
