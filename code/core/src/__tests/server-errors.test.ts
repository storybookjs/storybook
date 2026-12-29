import { describe, expect, it } from 'vitest';

import {
  OpenServiceRemoteCommandConfigDriftError,
  OpenServiceRemoteCommandUnhandledError,
  WebpackCompilationError,
} from '../server-errors.ts';

describe('OpenServiceRemoteCommandConfigDriftError', () => {
  it('reports the missing handler and scopes the restart guidance to the attached instance', () => {
    const error = new OpenServiceRemoteCommandConfigDriftError({
      serviceId: 'core/docgen',
      commandName: 'extractAllDocgen',
    });

    expect(error.message).toBe(
      'The Storybook this runtime is attached to reported it has no handler for remote command "core/docgen.extractAllDocgen". The two processes are running different configurations (for example a feature flag enabled in one but not the other) or different Storybook versions. Restart the attached Storybook so that it matches this process.'
    );
  });
});

describe('OpenServiceRemoteCommandUnhandledError', () => {
  it('describes an unacknowledged delegated command without blaming configuration', () => {
    const error = new OpenServiceRemoteCommandUnhandledError({
      serviceId: 'core/docgen',
      commandName: 'extractAllDocgen',
      delegated: true,
    });

    expect(error.message).toBe(
      'The Storybook this runtime is attached to did not acknowledge remote command "core/docgen.extractAllDocgen" in time — it may be busy or unreachable. Retry; note the command may still have executed on that instance.'
    );
    expect(error.message).not.toMatch(/configuration|restart/i);
  });

  it('describes an unimplemented command when not delegated', () => {
    const error = new OpenServiceRemoteCommandUnhandledError({
      serviceId: 'core/docgen',
      commandName: 'extractAllDocgen',
    });

    expect(error.message).toBe(
      'No runtime acknowledged remote command "core/docgen.extractAllDocgen"; its handler is not implemented in any connected runtime.'
    );
  });
});

describe('WebpackCompilationError', () => {
  it('should correctly handle error with stats.compilation.errors', () => {
    const errors = [
      new Error('Error 1 \u001B[4mmessage\u001B[0m'),
      new Error('\u001B[4mError\u001B[0m 2 message'),
    ];

    const webpackError = new WebpackCompilationError({ errors });

    expect(webpackError.data.errors[0].message).toEqual('Error 1 message');
    expect(webpackError.data.errors[1].message).toEqual('Error 2 message');
    expect(webpackError.documentation).toBe(false);
    expect(webpackError.message).toBe(
      'There were problems when compiling your code with Webpack.\nRun Storybook with --debug-webpack for more information.'
    );
  });

  it('adds migration guidance when @storybook/nextjs fails to resolve removed Node.js built-ins', () => {
    const webpackError = new WebpackCompilationError({
      frameworkName: '@storybook/nextjs',
      errors: [
        new Error("Module not found: Error: Can't resolve 'path' in '/app/node_modules/picomatch'"),
        new Error(
          "Module not found: Error: Can't resolve 'path' in '/app/node_modules/next-i18next'"
        ),
        new Error("Module not found: Error: Can't resolve 'url' in '/app/src'"),
      ],
    });

    expect(webpackError.documentation).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-most-nodejs-built-in-polyfills-removed-from-storybooknextjs'
    );
    expect(webpackError.message).toBe(
      [
        'There were problems when compiling your code with Webpack.',
        '@storybook/nextjs no longer polyfills these Node.js built-in modules in Storybook 11: path, url.',
        'Run Storybook with --debug-webpack for more information.',
        '',
        'More info: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-most-nodejs-built-in-polyfills-removed-from-storybooknextjs',
        '',
      ].join('\n')
    );
  });

  it.each([
    '@storybook/nextjs',
    '/workspace/node_modules/@storybook/nextjs',
    '/repo/node_modules/.pnpm/@storybook+nextjs@11.0.0/node_modules/@storybook/nextjs',
    'C:\\workspace\\node_modules\\@storybook\\nextjs',
  ])('matches framework %s and node: specifiers', (frameworkName) => {
    const webpackError = new WebpackCompilationError({
      frameworkName,
      errors: [new Error("Module not found: Error: Can't resolve 'node:os' in '/app/src'")],
    });

    expect(webpackError.documentation).toBe(
      'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#nextjs-most-nodejs-built-in-polyfills-removed-from-storybooknextjs'
    );
    expect(webpackError.message).toContain('os');
  });

  it.each([
    ['@storybook/react-webpack5', "Module not found: Error: Can't resolve 'path' in '/app/src'"],
    ['@storybook/nextjs-vite', "Module not found: Error: Can't resolve 'path' in '/app/src'"],
    [
      '/repo/node_modules/.pnpm/@storybook+nextjs-vite@11.0.0',
      "Module not found: Error: Can't resolve 'path' in '/app/src'",
    ],
    [undefined, "Module not found: Error: Can't resolve 'path' in '/app/src'"],
    ['@storybook/nextjs', "Module not found: Error: Can't resolve 'buffer' in '/app/src'"],
    ['@storybook/nextjs', "Module not found: Error: Can't resolve 'my-missing-pkg' in '/app/src'"],
  ])('leaves documentation unset for framework %s and error %s', (frameworkName, message) => {
    const webpackError = new WebpackCompilationError({
      frameworkName,
      errors: [new Error(message)],
    });

    expect(webpackError.documentation).toBe(false);
  });
});
