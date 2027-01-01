import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');

// The setup job generates the config before anything is installed, so these files are read
// without a YAML parser.
const readRootFile = (file: string) =>
  readFileSync(join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const stripYamlComment = (value: string) => {
  let quote: '"' | "'" | undefined;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote) {
      if (character === '\\' && quote === '"') {
        index += 1;
      } else if (character === quote) {
        if (quote === "'" && value[index + 1] === "'") {
          index += 1;
        } else {
          quote = undefined;
        }
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '#' && (index === 0 || /\s/.test(value[index - 1]))) {
      return value.slice(0, index).trimEnd();
    }
  }
  return value;
};

export function getPnpmVersion(): string {
  const { packageManager } = JSON.parse(readRootFile('package.json'));
  const version = /^pnpm@([^+]+)/.exec(packageManager ?? '')?.[1];
  if (!version) {
    throw new Error(`The root packageManager field pins no pnpm version: ${packageManager}`);
  }
  return version;
}

export function parseWorkspacePatterns(contents: string): string[] {
  const lines = contents.replaceAll('\r\n', '\n').split('\n');
  const packagesLine = lines.findIndex((line) => /^packages:\s*(?:#.*)?$/.test(line));
  if (packagesLine === -1) {
    throw new Error('pnpm-workspace.yaml has no packages list');
  }

  const patterns: string[] = [];
  for (const line of lines.slice(packagesLine + 1)) {
    if (/^\S/.test(line)) {
      break;
    }

    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const match = /^\s*-\s+(.+?)\s*$/.exec(line);
    if (!match) {
      throw new Error(`Invalid pnpm-workspace.yaml package entry: ${line}`);
    }
    patterns.push(stripYamlComment(match[1]).replace(/^(['"])(.*)\1$/, '$2'));
  }

  if (patterns.length === 0) {
    throw new Error('pnpm-workspace.yaml has no packages list');
  }
  if (patterns.some((pattern) => pattern.startsWith('!'))) {
    throw new Error('Negated pnpm-workspace.yaml package patterns are not supported here');
  }
  return patterns;
}

export function getWorkspaceDirs(): string[] {
  return parseWorkspacePatterns(readRootFile('pnpm-workspace.yaml'))
    .flatMap((pattern) => globSync(pattern, { cwd: ROOT }))
    .filter((dir) => existsSync(join(ROOT, dir, 'package.json')))
    .map((dir) => dir.split(sep).join('/'))
    .filter(
      (dir) =>
        !dir
          .split('/')
          .some((segment) => segment === 'node_modules' || segment === 'bower_components')
    )
    .sort();
}

export function getLockedVersion(importer: string, name: string): string {
  const block = readRootFile('pnpm-lock.yaml')
    .split(/^(?=\S)/m)
    .find((section) => section.startsWith('importers:'))
    ?.split(/^ {2}(?=\S)/m)
    .find((entry) => entry.startsWith(`${importer}:\n`));
  const version = block?.match(
    new RegExp(`^ {6}'?${escapeRegExp(name)}'?:\\n {8}specifier: .+\\n {8}version: ([^(\\s]+)`, 'm')
  )?.[1];
  if (!version) {
    throw new Error(`pnpm-lock.yaml locks no ${name} for the ${importer} importer`);
  }
  return version;
}
