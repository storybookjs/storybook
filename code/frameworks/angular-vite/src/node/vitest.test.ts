import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import { BUILDER_OPTIONS_ENV } from '../builder-options-env.ts';
import { type AngularVitestOptions, storybookAngularVitest } from './vitest.ts';

vi.mock('storybook/internal/node-logger', () => ({
  logger: { warn: vi.fn() },
}));

describe('storybookAngularVitest', () => {
  beforeEach(() => {
    delete process.env[BUILDER_OPTIONS_ENV];
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(() => {
    delete process.env[BUILDER_OPTIONS_ENV];
    vi.doUnmock('@angular/compiler');
  });

  it('sets the env var to the serialized options and returns the named plugin', () => {
    const options: AngularVitestOptions = {
      zoneless: false,
      styles: ['src/styles.css'],
      stylePreprocessorOptions: { loadPaths: ['src/styles'] },
    };

    const plugin = storybookAngularVitest(options);

    expect(plugin.name).toBe('storybook:angular-vitest-options');
    expect(JSON.parse(process.env[BUILDER_OPTIONS_ENV] as string)).toEqual(options);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('serializes omitted/empty options to {}', () => {
    storybookAngularVitest();

    expect(process.env[BUILDER_OPTIONS_ENV]).toBe('{}');
  });

  it('keeps the existing env value and warns once when options differ (no-clobber)', () => {
    process.env[BUILDER_OPTIONS_ENV] = JSON.stringify({ zoneless: true });

    storybookAngularVitest({ zoneless: false });

    expect(JSON.parse(process.env[BUILDER_OPTIONS_ENV] as string)).toEqual({ zoneless: true });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('does not warn when the existing env value equals the serialized options', () => {
    const options: AngularVitestOptions = { zoneless: false, styles: ['a.css'] };
    process.env[BUILDER_OPTIONS_ENV] = JSON.stringify(options);

    storybookAngularVitest(options);

    expect(JSON.parse(process.env[BUILDER_OPTIONS_ENV] as string)).toEqual(options);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('throws on non-serializable options and leaves the env var unset', () => {
    const circular: AngularVitestOptions = {};
    circular.self = circular;

    expect(() => storybookAngularVitest(circular)).toThrow(/non-serializable/);
    expect(process.env[BUILDER_OPTIONS_ENV]).toBeUndefined();
  });

  it('registers the compiler wrapper as a setup file, not the bare @angular/compiler specifier', () => {
    const config = (storybookAngularVitest().config as () => { test: { setupFiles: string[] } })();

    // See src/client/vitest-compiler-setup.ts for why it must not be the bare specifier.
    expect(config.test.setupFiles).toEqual([
      '@storybook/angular-vite/internal/vitest-compiler-setup',
    ]);
  });

  it('maps the setup specifier to the built compiler wrapper', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

    expect(pkg.exports['./internal/vitest-compiler-setup']).toBe(
      './dist/client/vitest-compiler-setup.js'
    );
  });

  it('evaluates @angular/compiler once when the setup file is re-imported under fresh URLs', async () => {
    let evaluations = 0;
    vi.doMock('@angular/compiler', () => {
      evaluations++;
      return {};
    });
    const wrapperUrl = new URL('../client/vitest-compiler-setup.ts', import.meta.url).href;

    // The way Vitest's browser tester re-imports setup files.
    await import(/* @vite-ignore */ `${wrapperUrl}?browserv=1`);
    await import(/* @vite-ignore */ `${wrapperUrl}?browserv=2`);

    expect(evaluations).toBe(1);
  });

  it('exports storybookAngularVitest as a function (export contract)', () => {
    expect(typeof storybookAngularVitest).toBe('function');
  });
});
