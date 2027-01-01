import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join } from 'pathe';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveAddonOptimizeDeps } from './resolve-addon-optimize-deps.ts';

const addon = '@example/addon';
const specifier = `${addon}/blocks`;
const configPackage = '@example/config';
let fixture: string;
let project: string;
let config: string;
let preset: string;

function manifest(path: string, name: string, dependencies: Record<string, string> = {}) {
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'package.json'), JSON.stringify({ name, dependencies }));
}

function link(source: string, target: string) {
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(source, target, 'junction');
}

beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'storybook-addon-optimizer-'));
  project = join(fixture, 'app');
  config = join(fixture, 'shared');
  const installedAddon = join(fixture, 'store', 'addon');
  manifest(project, 'app', { [configPackage]: 'workspace:*' });
  manifest(config, configPackage, { [addon]: '1.0.0' });
  manifest(installedAddon, addon);
  link(config, join(project, 'node_modules', configPackage));
  link(installedAddon, join(config, 'node_modules', addon));
  preset = join(installedAddon, 'dist', 'preset.js');
  mkdirSync(dirname(preset), { recursive: true });
  writeFileSync(preset, '');
});

afterEach(() => rmSync(fixture, { recursive: true, force: true }));

describe('resolveAddonOptimizeDeps', () => {
  it('uses the declared workspace config dependency to resolve an addon self-reference', () => {
    expect(resolveAddonOptimizeDeps([specifier], project, [preset])).toEqual([
      `${configPackage} > ${specifier}`,
    ]);
  });

  it('does not choose an unrelated dependency just because it can resolve the addon', () => {
    const unrelated = join(fixture, 'unrelated');
    manifest(unrelated, 'unrelated');
    manifest(project, 'app', { unrelated: '1.0.0', [configPackage]: 'workspace:*' });
    link(unrelated, join(project, 'node_modules', 'unrelated'));
    link(join(fixture, 'store', 'addon'), join(unrelated, 'node_modules', addon));
    expect(resolveAddonOptimizeDeps([specifier], project, [preset])).toEqual([
      `${configPackage} > ${specifier}`,
    ]);
  });

  it('resolves addon-rooted chains through the shared configuration dependency', () => {
    const entries = [`${addon} > axe-core`, `${addon}/blocks > @mdx-js/react`];
    expect(resolveAddonOptimizeDeps(entries, project, [preset])).toEqual(
      entries.map((entry) => `${configPackage} > ${entry}`)
    );
  });

  it('preserves directly installed dependencies', () => {
    link(join(fixture, 'store', 'addon'), join(project, 'node_modules', addon));
    expect(resolveAddonOptimizeDeps([specifier, `${addon} > axe-core`], project, [preset])).toEqual(
      [specifier, `${addon} > axe-core`]
    );
  });

  it('does not select a different copy of the addon', () => {
    const otherAddon = join(fixture, 'store', 'other-addon');
    manifest(otherAddon, addon);
    expect(resolveAddonOptimizeDeps([specifier], project, [otherAddon])).toEqual([specifier]);
  });

  it('does not choose between two active installations', () => {
    const otherAddon = join(fixture, 'store', 'other-addon');
    manifest(otherAddon, addon);
    expect(resolveAddonOptimizeDeps([specifier], project, [preset, otherAddon])).toEqual([
      specifier,
    ]);
  });

  it('leaves aliases, explicit nested entries, globs, paths and unrelated IDs alone', () => {
    const entries = [
      specifier,
      `${configPackage} > ${specifier}`,
      `${addon}/**`,
      join(fixture, 'runtime.js'),
      'another-package',
    ];
    expect(resolveAddonOptimizeDeps(entries, project, [preset], [addon])).toEqual(entries);
    expect(resolveAddonOptimizeDeps([specifier], project, [preset], [/^@example\//])).toEqual([
      specifier,
    ]);
  });

  it('does not attribute a different nested package preset to its enclosing addon', () => {
    const nested = join(fixture, 'store', 'addon', 'nested');
    manifest(nested, 'different-package');
    expect(resolveAddonOptimizeDeps([specifier], project, [nested])).toEqual([specifier]);
  });

  it('does not guess a package when the contributing preset is unknown', () => {
    expect(resolveAddonOptimizeDeps([specifier], project, [])).toEqual([specifier]);
  });
});
