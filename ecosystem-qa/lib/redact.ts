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

const redactVisible = (text: string): string => {
  let redacted = text;
  for (const pattern of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, (match, prefix?: string) =>
      typeof prefix === 'string' ? `${prefix}${REDACTED}` : REDACTED
    );
  }
  return redacted.replace(BASE64_RUN, (run) => (decodesToSecret(run) ? REDACTED : run));
};

// A text that holds a credential comes back without its colour codes, because one of them may sit
// inside the credential. Any other text comes back as it is.
export const redactSecrets = (text: string): string => {
  const visible = text.replace(ANSI_ESCAPE, '');
  const redacted = redactVisible(visible);
  return redacted === visible ? text : redacted;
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
