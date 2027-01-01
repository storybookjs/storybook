import os from 'node:os';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MainFileEvaluationError } from '../server-errors.ts';
import { cleanPaths, getErrorHash, normalizeErrorMessage, sanitizeError } from './sanitize.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe(`Errors Helpers`, () => {
  describe(`sanitizeError`, () => {
    it(`Sanitizes ansi codes in error`, () => {
      const errorMessage = `\u001B[4mStorybook\u001B[0m`;
      let e: any;
      try {
        throw new Error(errorMessage);
      } catch (error) {
        e = error;
      }

      const sanitizedError = sanitizeError(e);

      expect(sanitizedError.message).toEqual('Storybook');
      expect(sanitizedError.stack).toContain('Error: Storybook');
    });

    it(`Sanitizes current path from error stacktraces`, () => {
      const errorMessage = `Test error message`;
      const mockCwd = `/Users/testuser/project`;
      const mockCwdSpy = vi.spyOn(process, `cwd`).mockImplementation(() => mockCwd);

      const e = {
        message: errorMessage,
        stack: `
          Error: Test error message
            at Object.<anonymous> (${mockCwd}/src/index.js:1:32)
            at Object.<anonymous> (${mockCwd}/node_modules/some-lib/index.js:1:69)
            at Module._compile (internal/modules/cjs/loader.js:736:30)
        `,
        name: 'Error',
      };

      expect(e).toBeDefined();
      expect(e.message).toEqual(errorMessage);
      expect(e.stack).toEqual(expect.stringContaining(mockCwd));

      const sanitizedError = sanitizeError(e as Error, '/');

      expect(sanitizedError.message).toEqual(errorMessage);
      expect(sanitizedError.stack).toEqual(expect.not.stringContaining(mockCwd));
      expect(sanitizedError.stack).toEqual(expect.stringContaining('$SNIP'));

      mockCwdSpy.mockRestore();
    });

    it(`Sanitizes a section of the current path from error stacktrace`, () => {
      const errorMessage = `this is a test`;

      const e = {
        message: errorMessage,
        stack: `
        Error: this is an error
          at Object.<anonymous> (/Users/username/Code/storybook-app/storybook-config.js:1:32)
          at Object.<anonymous> (/Users/username/Code/storybook-app/node_module/storybook-telemetry/blah.js:1:69)
          at Object.<anonymous> (/Users/username/Code/storybook-app/node_module/fake-path/index.js:1:41)
          at Object.<anonymous> (/Users/username/.fake-path/index.js:1:69)
          at Module._compile (internal/modules/cjs/loader.js:736:30)
          at Object.Module._extensions..js (internal/modules/cjs/loader.js:747:10)
          at Module.load (internal/modules/cjs/loader.js:628:32)
          at tryModuleLoad (internal/modules/cjs/loader.js:568:12)
          at Function.Module._load (internal/modules/cjs/loader.js:560:3)
          at Function.Module.runMain (internal/modules/cjs/loader.js:801:12)
          at executeUserCode (internal/bootstrap/node.js:526:15)
          at startMainThreadExecution (internal/bootstrap/node.js:439:3)
        `,
      };

      expect(e).toBeDefined();
      expect(e.message).toEqual(errorMessage);
      expect(e.stack).toBeDefined();

      const mockCwd = vi
        .spyOn(process, `cwd`)
        .mockImplementation(() => `/Users/username/Code/storybook-app`);

      expect(e.stack).toEqual(expect.stringContaining(`username`));

      const sanitizedError = sanitizeError(e as Error, `/`);

      expect(sanitizedError.message.includes(errorMessage)).toBe(true);
      expect(sanitizedError.stack).toEqual(expect.not.stringContaining(`username`));
      const result = sanitizedError.stack.match(/\$SNIP/g) as Array<string>;
      expect(result.length).toBe(4);

      mockCwd.mockRestore();
    });
  });
  describe(`cleanPaths`, () => {
    it.each([`storybook-config.js`, `src/pages/index.js`])(
      `should clean path on unix: %s`,
      (filePath) => {
        const cwdMockPath = `/Users/username/storybook-app`;
        const mockCwd = vi.spyOn(process, `cwd`).mockImplementation(() => cwdMockPath);

        const errorMessage = `Path 1 /Users/Username/storybook-app/${filePath} Path 2 /Users/username/storybook-app/${filePath}`;

        expect(cleanPaths(errorMessage, `/`)).toBe(
          `Path 1 $SNIP/${filePath} Path 2 $SNIP/${filePath}`
        );
        mockCwd.mockRestore();
      }
    );

    it.each([`storybook-config.js`, `src\\pages\\index.js`])(
      `should clean path on windows: %s`,
      (filePath) => {
        const cwdMockPath = `C:\\Users\\username\\storybook-app`;

        const mockCwd = vi.spyOn(process, `cwd`).mockImplementationOnce(() => cwdMockPath);

        const errorMessage = `Path 1 C:\\Users\\username\\storybook-app\\${filePath} Path 2 c:\\Users\\username\\storybook-app\\${filePath}`;
        expect(cleanPaths(errorMessage, `\\`)).toBe(
          `Path 1 $SNIP\\${filePath} Path 2 $SNIP\\${filePath}`
        );
        mockCwd.mockRestore();
      }
    );

    describe(`package manager caches and home paths`, () => {
      it(`should sanitize pnpm store under a different cwd`, () => {
        const input = `/home/sandbox/project/node_modules/.pnpm/@storybook+addon-docs@10.0.2_@types+react@19.2.2_esbuild@0.25.10_rollup@4.31.0_storyboo_7cb8a1f4d4ca81d0abdb0f0cfacb0423/node_modules/@storybook/addon-docs`;
        const separator = `/`;
        const homedir = `/home/sandbox`;
        const cwd = `/var/build`;
        const retainedSegment = `@storybook/addon-docs`;
        const forbidden = `sandbox`;

        vi.spyOn(process, `cwd`).mockImplementation(() => cwd);
        vi.spyOn(os, `homedir`).mockImplementation(() => homedir);

        const sanitized = cleanPaths(input, separator);
        expect(sanitized).toMatchInlineSnapshot(
          `"$SNIP/project/node_modules/.pnpm/@storybook+addon-docs@10.0.2_@types+react@19.2.2_esbuild@0.25.10_rollup@4.31.0_storyboo_7cb8a1f4d4ca81d0abdb0f0cfacb0423/node_modules/@storybook/addon-docs"`
        );

        expect(sanitized).toContain(`$SNIP`);
        expect(sanitized).toContain(retainedSegment);
        expect(sanitized.toLowerCase()).not.toContain(forbidden.toLowerCase());
        expect(sanitized.toLowerCase()).not.toContain(homedir.toLowerCase());
      });

      it(`should sanitize yarn berry cache in home`, () => {
        const input = `/home/foo/.yarn/berry/cache/@storybook-addon-interactions-npm-7.6.1-9e0ac1ff40-10.zip/node_modules/@storybook/addon-interactions`;
        const separator = `/`;
        const homedir = `/home/foo`;
        const cwd = `/workspace`;
        const retainedSegment = `@storybook/addon-interactions`;
        const forbidden = `foo`;

        vi.spyOn(process, `cwd`).mockImplementation(() => cwd);
        vi.spyOn(os, `homedir`).mockImplementation(() => homedir);

        const sanitized = cleanPaths(input, separator);

        expect(sanitized).toMatchInlineSnapshot(
          `"$SNIP/.yarn/berry/cache/@storybook-addon-interactions-npm-7.6.1-9e0ac1ff40-10.zip/node_modules/@storybook/addon-interactions"`
        );
        expect(sanitized).toContain(`$SNIP`);
        expect(sanitized).toContain(retainedSegment);
        expect(sanitized.toLowerCase()).not.toContain(forbidden.toLowerCase());
        expect(sanitized.toLowerCase()).not.toContain(homedir.toLowerCase());
      });

      it(`should sanitize node_modules path outside current cwd`, () => {
        const input = `/Users/foo/project/node_modules/@storybook/addon-links/dist/cjs/index.js`;
        const separator = `/`;
        const homedir = `/Users/foo`;
        const cwd = `/tmp/storybook`;
        const retainedSegment = `@storybook/addon-links`;
        const forbidden = `foo`;

        vi.spyOn(process, `cwd`).mockImplementation(() => cwd);
        vi.spyOn(os, `homedir`).mockImplementation(() => homedir);

        const sanitized = cleanPaths(input, separator);

        expect(sanitized).toMatchInlineSnapshot(
          `"$SNIP/project/node_modules/@storybook/addon-links/dist/cjs/index.js"`
        );
        expect(sanitized).toContain(`$SNIP`);
        expect(sanitized).toContain(retainedSegment);
        expect(sanitized.toLowerCase()).not.toContain(forbidden.toLowerCase());
        expect(sanitized.toLowerCase()).not.toContain(homedir.toLowerCase());
      });

      it(`should sanitize windows yarn berry cache with backslashes`, () => {
        const input = `C:\\Users\\Foo\\AppData\\Local\\Yarn\\Berry\\cache\\@storybook-addon-measure-npm-7.6.21-61d2a610cb-10.zip\\node_modules\\@storybook\\addon-measure`;
        const separator = `\\`;
        const homedir = `C:\\Users\\Foo`;
        const cwd = `C:\\build`;
        const retainedSegment = `@storybook\\addon-measure`;
        const forbidden = `Foo`;

        vi.spyOn(process, `cwd`).mockImplementation(() => cwd);
        vi.spyOn(os, `homedir`).mockImplementation(() => homedir);

        const sanitized = cleanPaths(input, separator);

        expect(sanitized).toMatchInlineSnapshot(
          `"$SNIP\\AppData\\Local\\Yarn\\Berry\\cache\\@storybook-addon-measure-npm-7.6.21-61d2a610cb-10.zip\\node_modules\\@storybook\\addon-measure"`
        );
        expect(sanitized).toContain(`$SNIP`);
        expect(sanitized).toContain(retainedSegment);
        expect(sanitized.toLowerCase()).not.toContain(forbidden.toLowerCase());
        expect(sanitized.toLowerCase()).not.toContain(homedir.toLowerCase());
      });

      it(`should sanitize windows path using forward slashes`, () => {
        const input = `/C:/Users/Foo/OneDrive%20-%20DFe%20Project/Desktop/library/node_modules/@storybook/addon-coverage`;
        const separator = `/`;
        const homedir = `C:/Users/Foo`;
        const cwd = `C:/build`;
        const retainedSegment = `@storybook/addon-coverage`;
        const forbidden = `Foo`;

        vi.spyOn(process, `cwd`).mockImplementation(() => cwd);
        vi.spyOn(os, `homedir`).mockImplementation(() => homedir);

        const sanitized = cleanPaths(input, separator);

        expect(sanitized).toMatchInlineSnapshot(
          `"/$SNIP/OneDrive%20-%20DFe%20Project/Desktop/library/node_modules/@storybook/addon-coverage"`
        );
        expect(sanitized).toContain(`$SNIP`);
        expect(sanitized).toContain(retainedSegment);
        expect(sanitized.toLowerCase()).not.toContain(forbidden.toLowerCase());
        expect(sanitized.toLowerCase()).not.toContain(homedir.toLowerCase());
      });
    });
  });

  describe(`normalizeErrorMessage`, () => {
    beforeEach(() => {
      vi.spyOn(process, `cwd`).mockReturnValue(`/home/ada/my app`);
      vi.spyOn(os, `homedir`).mockReturnValue(`/home/ada`);
    });

    it.each([
      {
        name: `a stack frame line`,
        input: `Error: boom\n    at foo (/app/x.js:1:2)`,
        expected: `Error: boom`,
      },
      {
        name: `a node: stack frame line`,
        input: `Error: boom\n    at node:internal/main:3:4`,
        expected: `Error: boom`,
      },
      {
        name: `a Windows stack frame line`,
        input: `Error: boom\n    at foo (C:\\app\\x.js:1:2)`,
        expected: `Error: boom`,
      },
      {
        name: `an async stack frame line`,
        input: `Error: boom\n    at async Promise.all (index 0)`,
        expected: `Error: boom`,
      },
      {
        name: `colour codes`,
        input: `\u001B[33mmain.ts\u001B[39m failed`,
        expected: `main.ts failed`,
      },
      {
        name: `repeated whitespace and line breaks`,
        input: `two   spaces\n\nand lines`,
        expected: `two spaces and lines`,
      },
    ])(`removes $name`, ({ input, expected }) => {
      expect(normalizeErrorMessage(input)).toBe(expected);
    });

    it.each([
      {
        name: `an absolute POSIX path`,
        input: `from /srv/app/.storybook/main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a path under cwd with spaces`,
        input: `from /home/ada/my app/src/x.ts`,
        expected: `from <path>`,
      },
      {
        name: `a ./ path`,
        input: `from ./src/Button.tsx`,
        expected: `from <path>`,
      },
      {
        name: `a ../ path`,
        input: `from ../shared/theme.ts`,
        expected: `from <path>`,
      },
      {
        name: `a ~/ path`,
        input: `from ~/projects/app/main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a Windows path`,
        input: `from C:\\work\\app\\main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a Windows network path`,
        input: `from \\\\server\\share\\app\\main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a Windows path with slashes`,
        input: `from D:/work/app/main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a file URL`,
        input: `from file:///srv/app/main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a Windows file URL`,
        input: `from file:///C:/work/app/main.ts`,
        expected: `from <path>`,
      },
      {
        name: `a path with its position`,
        input: `from /srv/app/main.ts:12:5`,
        expected: `from <path>`,
      },
      {
        name: `a path in single quotes`,
        input: `read '/srv/app/main.ts'`,
        expected: `read '<path>'`,
      },
      {
        name: `a path in double quotes`,
        input: `read "/srv/app/main.ts"`,
        expected: `read "<path>"`,
      },
      {
        name: `a path in backticks`,
        input: 'read `/srv/app/main.ts`',
        expected: 'read `<path>`',
      },
      {
        name: `a path after =`,
        input: `configDir=/srv/app/.storybook`,
        expected: `configDir=<path>`,
      },
      {
        name: `paths in a list`,
        input: `paths [/srv/a.ts,/srv/b.ts]`,
        expected: `paths [<path>,<path>]`,
      },
      {
        name: `a position after a name`,
        input: `main.ts:12:5`,
        expected: `main.ts:<line>:<col>`,
      },
      {
        name: `a line after a name`,
        input: `main.ts:12`,
        expected: `main.ts:<line>`,
      },
      {
        name: `a parser position`,
        input: `Unexpected token (3:10)`,
        expected: `Unexpected token (<line>:<col>)`,
      },
      {
        name: `an esbuild position`,
        input: `<stdin>:2:39: ERROR: Expected "}"`,
        expected: `<stdin>:<line>:<col>: ERROR: Expected "}"`,
      },
      {
        name: `the position of a node: module`,
        input: `node:internal/modules/run_main:123:26`,
        expected: `node:internal/modules/run_main:<line>:<col>`,
      },
      {
        name: `a port`,
        input: `Port localhost:6006 is in use`,
        expected: `Port localhost:<line> is in use`,
      },
      {
        name: `Windows separators between path characters`,
        input: `.storybook\\main.ts`,
        expected: `.storybook/main.ts`,
      },
    ])(`replaces $name`, ({ input, expected }) => {
      expect(normalizeErrorMessage(input)).toBe(expected);
    });

    it.each([
      {
        name: `npm`,
        input: `/srv/app/node_modules/@storybook/react-vite/dist/preset.js`,
        expected: `node_modules/@storybook/react-vite/dist/preset.js`,
      },
      {
        name: `pnpm`,
        input: `/srv/app/node_modules/.pnpm/@storybook+react-vite@11.0.0/node_modules/@storybook/react-vite/dist/preset.js`,
        expected: `node_modules/@storybook/react-vite/dist/preset.js`,
      },
      {
        name: `the Yarn cache`,
        input: `/srv/app/.yarn/cache/react-npm-19.0.0-abc.zip/node_modules/react/index.js`,
        expected: `node_modules/react/index.js`,
      },
      {
        name: `Windows`,
        input: `C:\\app\\node_modules\\@storybook\\react-vite\\dist\\node.js`,
        expected: `node_modules/@storybook/react-vite/dist/node.js`,
      },
      {
        name: `Windows, with cwd removed by Node`,
        input: `\\node_modules\\@storybook\\react-vite\\dist\\node.js`,
        expected: `node_modules/@storybook/react-vite/dist/node.js`,
      },
    ])(`keeps the package part of a path inside node_modules on $name`, ({ input, expected }) => {
      expect(normalizeErrorMessage(input)).toBe(expected);
    });

    it.each([
      {
        name: `a scoped package specifier`,
        input: `Cannot find package '@storybook/react-vite'`,
      },
      {
        name: `a package subpath specifier`,
        input: `Cannot find module 'react-dom/client'`,
      },
      {
        name: `a URL`,
        input: `See https://storybook.js.org/docs/faq`,
      },
      {
        name: `a node: specifier`,
        input: `node:fs failed`,
      },
      {
        name: `a version`,
        input: `version 11.0.0-alpha.1`,
      },
      {
        name: `a slash inside a word`,
        input: `Expected 1/2 of the stories`,
      },
      {
        name: `a line that starts with "at" in prose`,
        input: `Story indexing failed: at least one story must be exported`,
      },
      {
        name: `a lone slash`,
        input: `Expected / but got x`,
      },
      {
        name: `a relative path without ./ (a known limit)`,
        input: `Could not resolve "Button" from src/stories/Button.stories.tsx`,
      },
      {
        name: `a package subpath that is not exported`,
        input: `Package subpath './node' is not defined by "exports" in node_modules/vitest/package.json`,
      },
      {
        name: `a config file name without a folder`,
        input: `Storybook couldn't evaluate your main.ts file.`,
      },
    ])(`keeps $name`, ({ input }) => {
      expect(normalizeErrorMessage(input)).toBe(input);
    });

    it(`joins a prose line that starts with "at" to the line before it`, () => {
      expect(
        normalizeErrorMessage(`Story indexing failed:\nat least one story must be exported`)
      ).toBe(`Story indexing failed: at least one story must be exported`);
    });

    it(`replaces an escape sequence as if it were a path (a known limit)`, () => {
      expect(normalizeErrorMessage(`Invalid regex \\d+\\w in pattern`)).toBe(
        `Invalid regex <path> in pattern`
      );
    });

    it(`keeps the tail of a path with spaces outside cwd and home`, () => {
      expect(normalizeErrorMessage(`from /srv/other dir/x.ts`)).toBe(`from <path> dir/x.ts`);
    });
  });

  describe(`getErrorHash`, () => {
    beforeEach(() => {
      vi.spyOn(process, `cwd`).mockReturnValue(`/home/ada/my app`);
      vi.spyOn(os, `homedir`).mockReturnValue(`/home/ada`);
    });

    const moduleNotFound = (stack: string) =>
      Object.assign(new Error(stack.split('\n')[0]), { stack });

    const node22Stack = [
      `Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@storybook/react-vite' imported from /home/ada/app/.storybook/main.ts`,
      `    at Object.getPackageJSONURL (node:internal/modules/package_json_reader:268:9)`,
      `    at packageResolve (node:internal/modules/esm/resolve:768:81)`,
      `    at moduleResolve (node:internal/modules/esm/resolve:854:18)`,
    ].join('\n');
    const node24Stack = [
      `Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@storybook/react-vite' imported from C:\\Users\\Grace Hopper\\work\\site\\.storybook\\main.ts`,
      `    at Object.getPackageJSONURL (node:internal/modules/package_json_reader:301:9)`,
      `    at packageResolve (node:internal/modules/esm/resolve:767:81)`,
      `    at moduleResolve (node:internal/modules/esm/resolve:853:18)`,
      `    at defaultResolve (node:internal/modules/esm/resolve:983:11)`,
    ].join('\n');

    it(`gives one hash for the same main config error on two Node versions and two paths`, () => {
      vi.spyOn(os, `homedir`).mockReturnValue(`C:\\Users\\Grace Hopper`);

      const onNode22 = new MainFileEvaluationError({
        location: `.storybook/main.ts`,
        error: moduleNotFound(node22Stack),
      });
      const onNode24 = new MainFileEvaluationError({
        location: `.storybook/main.ts`,
        error: moduleNotFound(node24Stack),
      });

      expect(normalizeErrorMessage(onNode22.message)).toMatchInlineSnapshot(
        `"Storybook couldn't evaluate your .storybook/main.ts file. Original error: Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@storybook/react-vite' imported from <path>"`
      );
      expect(getErrorHash(onNode24)).toBe(getErrorHash(onNode22));
    });

    it(`gives different hashes for different missing packages`, () => {
      const missingVue = new Error(
        `Cannot find package '@storybook/vue3-vite' imported from /app/.storybook/main.ts`
      );
      const missingReact = new Error(
        `Cannot find package '@storybook/react-vite' imported from /app/.storybook/main.ts`
      );

      expect(getErrorHash(missingVue)).not.toBe(getErrorHash(missingReact));
    });

    it(`gives different hashes for different subpaths that a package does not export`, () => {
      const subpathError = (subpath: string) =>
        new Error(
          `Package subpath '${subpath}' is not defined by "exports" in /app/node_modules/vitest/package.json imported from /app/.storybook/main.ts`
        );

      expect(getErrorHash(subpathError(`./node`))).not.toBe(
        getErrorHash(subpathError(`./browser`))
      );
    });

    it(`gives one hash for a missing peer on Windows and on POSIX`, () => {
      const frame = `\n    at Object.getPackageJSONURL (node:internal/modules/package_json_reader:314:9)`;
      const posix = new MainFileEvaluationError({
        location: `.storybook/main.ts`,
        error: moduleNotFound(
          `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite' imported from /node_modules/@storybook/react-vite/dist/node.js${frame}`
        ),
      });
      const windows = new MainFileEvaluationError({
        location: `.storybook\\main.ts`,
        error: moduleNotFound(
          `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite' imported from \\node_modules\\@storybook\\react-vite\\dist\\node.js${frame}`
        ),
      });

      expect(getErrorHash(windows)).toBe(getErrorHash(posix));
    });

    it(`gives one hash for one esbuild syntax error at any position`, () => {
      const at = (position: string) =>
        new MainFileEvaluationError({
          location: `.storybook/main.ts`,
          error: moduleNotFound(
            `Error: Transform failed with 1 error:\n<stdin>:${position}: ERROR: Expected "}" but found "foo"\n    at failureErrorWithLog (/app/node_modules/esbuild/lib/main.js:1748:15)`
          ),
        });

      expect(getErrorHash(at(`7:3`))).toBe(getErrorHash(at(`2:39`)));
    });

    it(`keeps package specifiers when the home folder is the file system root`, () => {
      vi.spyOn(os, `homedir`).mockReturnValue(`/`);

      expect(
        normalizeErrorMessage(
          `Cannot find package '@storybook/react-vite' imported from /srv/app/.storybook/main.ts`
        )
      ).toBe(`Cannot find package '@storybook/react-vite' imported from <path>`);
    });

    it(`gives one hash for one main config error in any config folder`, () => {
      const inFolder = (location: string) =>
        new MainFileEvaluationError({
          location,
          error: new Error(
            `Cannot find package 'vite' imported from /srv/app/node_modules/@storybook/react-vite/dist/node.js`
          ),
        });

      expect(getErrorHash(inFolder(`config/storybook/main.ts`))).toBe(
        getErrorHash(inFolder(`.storybook/main.ts`))
      );
    });

    it.each([
      { name: `an object without a message`, error: {}, expected: `NO_MESSAGE` },
      { name: `a thrown string`, error: `boom`, expected: `NO_MESSAGE` },
      { name: `null`, error: null, expected: `NO_MESSAGE` },
      { name: `an error without a message`, error: new Error(), expected: `EMPTY_MESSAGE` },
      {
        name: `an error whose message is only a stack frame`,
        error: new Error(`    at foo (/app/x.js:1:2)`),
        expected: `EMPTY_MESSAGE`,
      },
    ])(`marks $name`, ({ error, expected }) => {
      expect(getErrorHash(error)).toBe(expected);
    });

    it(`replaces every occurrence of the location`, () => {
      const error = (message: string) =>
        Object.assign(new Error(message), { data: { location: `config/sb/main.ts` } });

      expect(getErrorHash(error(`config/sb/main.ts failed, see config/sb/main.ts`))).toBe(
        getErrorHash(new Error(`<path> failed, see <path>`))
      );
    });

    it(`ignores a location that is not a string`, () => {
      const error = Object.assign(new Error(`config/sb/main.ts failed`), { data: { location: 7 } });

      expect(getErrorHash(error)).toBe(getErrorHash(new Error(`config/sb/main.ts failed`)));
    });
  });
});
