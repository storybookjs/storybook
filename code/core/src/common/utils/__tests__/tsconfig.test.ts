import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../paths.ts', { spy: true });

import {
  findTsconfigPathForFile,
  findTsconfigPathForPath,
  getTsconfigCustomConditions,
  getTsconfigExtendsChain,
  getTsconfigPathsBaseDir,
} from '../tsconfig.ts';
import * as paths from '../paths.ts';

const tempDirs: string[] = [];

beforeEach(() => {
  vi.mocked(paths.getProjectRoot).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();

  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('findTsconfigPathForFile', () => {
  it('uses the referenced app tsconfig for Vite-style project references', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.node.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
          paths: {
            '@ui/*': ['src/*'],
          },
        },
        include: ['src'],
      }),
      'tsconfig.node.json': JSON.stringify({
        include: ['vite.config.ts'],
      }),
      'src/Button.tsx': 'export const Button = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
  });

  it('keeps reference order for same-directory sibling tsconfigs that both match the file', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.node.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
        },
        include: ['src'],
      }),
      'tsconfig.node.json': JSON.stringify({
        compilerOptions: {
          module: 'ESNext',
        },
      }),
      'src/Button.tsx': 'export const Button = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
  });

  it('falls back to the nearest discovered tsconfig when no reference matches the file', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
        },
      }),
      'src/Button.tsx': 'export const Button = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.json')
    );
  });

  it('reads referenced tsconfigs that use JSONC trailing commas', () => {
    const dir = createTempProject({
      'tsconfig.json': `{
        "files": [],
        "references": [
          { "path": "./tsconfig.app.json" },
        ],
      }`,
      'tsconfig.app.json': `{
        "compilerOptions": {
          "baseUrl": ".",
        },
        "include": ["src"],
      }`,
      'src/Button.tsx': 'export const Button = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
  });

  it('uses include globs inherited via extends from a nested autogen config', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        extends: './generated/autogen.tsconfig.json',
      }),
      'generated/autogen.tsconfig.json': JSON.stringify({
        include: ['../**/*.tsx'],
      }),
      'src/Button.tsx': 'export const Button = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.json')
    );
  });

  it('does not treat a referenced project as owning files outside its extended include', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        extends: './generated/autogen.tsconfig.json',
        compilerOptions: {
          baseUrl: '.',
        },
      }),
      'generated/autogen.tsconfig.json': JSON.stringify({
        include: ['../src/components/**/*.tsx'],
      }),
      'src/components/Button.tsx': 'export const Button = () => null;',
      'src/utils/helper.ts': 'export const helper = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/components/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
    // Without extends resolution, the app config would default to **/* and incorrectly own helper.ts.
    expect(findTsconfigPathForFile(dir, join(dir, 'src/utils/helper.ts'))).toBe(
      join(dir, 'tsconfig.json')
    );
  });

  it('lets a leaf include override an extended include', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        extends: './tsconfig.base.json',
        include: ['src/components'],
      }),
      'tsconfig.base.json': JSON.stringify({
        include: ['src'],
      }),
      'src/components/Button.tsx': 'export const Button = () => null;',
      'src/utils/helper.ts': 'export const helper = () => null;',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/components/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
    expect(findTsconfigPathForFile(dir, join(dir, 'src/utils/helper.ts'))).toBe(
      join(dir, 'tsconfig.json')
    );
  });
});

describe('findTsconfigPathForPath', () => {
  it('does not dirname directories when resolving from an importer basedir', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
        },
      }),
      'src/Button.tsx': 'export const Button = () => null;',
      'nested/tsconfig.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
        },
      }),
      'nested/src/Button.tsx': 'export const Button = () => null;',
    });

    // Directory input must search from that directory, not its parent.
    expect(findTsconfigPathForPath(join(dir, 'nested/src'))).toBe(
      join(dir, 'nested/tsconfig.json')
    );
    // File input still uses file-aware ownership.
    expect(findTsconfigPathForPath(join(dir, 'nested/src/Button.tsx'))).toBe(
      join(dir, 'nested/tsconfig.json')
    );
  });
});

describe('getTsconfigPathsBaseDir', () => {
  it('uses the parent config directory when paths are inherited without baseUrl', () => {
    const dir = createTempProject({
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: {
          paths: {
            '@tools/my-plugin': ['./tools/my-plugin/src'],
            '@tools/my-plugin/*': ['./tools/my-plugin/src/*'],
          },
        },
      }),
      'test-app/tsconfig.json': JSON.stringify({
        extends: '../tsconfig.base.json',
        compilerOptions: {
          module: 'esnext',
        },
      }),
    });

    expect(getTsconfigPathsBaseDir(join(dir, 'test-app/tsconfig.json'))).toBe(dir);
  });

  it('uses the resolved parent baseUrl when the parent defines both baseUrl and paths', () => {
    const dir = createTempProject({
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
          paths: {
            '@tools/my-plugin/*': ['./tools/my-plugin/src/*'],
          },
        },
      }),
      'test-app/tsconfig.json': JSON.stringify({
        extends: '../tsconfig.base.json',
      }),
    });

    expect(getTsconfigPathsBaseDir(join(dir, 'test-app/tsconfig.json'))).toBe(dir);
  });

  it('uses the leaf directory when a single tsconfig defines paths without baseUrl', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          paths: {
            '@lib/*': ['./src/lib/*'],
          },
        },
      }),
    });

    expect(getTsconfigPathsBaseDir(join(dir, 'tsconfig.json'))).toBe(dir);
  });

  it('resolves an explicit baseUrl relative to the config that defined it', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          baseUrl: 'src',
          paths: {
            '@/*': ['./*'],
          },
        },
      }),
    });

    expect(getTsconfigPathsBaseDir(join(dir, 'tsconfig.json'))).toBe(join(dir, 'src'));
  });

  it('uses the leaf directory when the child defines its own paths', () => {
    const dir = createTempProject({
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: {
          paths: {
            '@tools/*': ['./tools/*'],
          },
        },
      }),
      'test-app/tsconfig.json': JSON.stringify({
        extends: '../tsconfig.base.json',
        compilerOptions: {
          paths: {
            '@app/*': ['./src/*'],
          },
        },
      }),
    });

    expect(getTsconfigPathsBaseDir(join(dir, 'test-app/tsconfig.json'))).toBe(
      join(dir, 'test-app')
    );
  });
});

describe('getTsconfigCustomConditions', () => {
  it('reads the customConditions of a tsconfig', () => {
    const dir = createTempProject({
      'tsconfig.json': JSON.stringify({ compilerOptions: { customConditions: ['source'] } }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'tsconfig.json'))).toEqual(['source']);
  });

  it('inherits customConditions through extends', () => {
    const dir = createTempProject({
      'tsconfig.base.json': JSON.stringify({ compilerOptions: { customConditions: ['source'] } }),
      'app/tsconfig.json': JSON.stringify({ extends: '../tsconfig.base.json' }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'app/tsconfig.json'))).toEqual(['source']);
  });

  it.each([
    ['by the path of a file in it', '@repo/tsconfig/base.json', {}],
    ['by that path without the extension', '@repo/tsconfig/base', {}],
    ['by the `tsconfig` field of its package.json', '@repo/tsconfig', { tsconfig: './base.json' }],
  ])('inherits customConditions from a config in a package, %s', (_, specifier, fields) => {
    const dir = createTempProject({
      'node_modules/@repo/tsconfig/package.json': JSON.stringify({
        name: '@repo/tsconfig',
        ...fields,
      }),
      'node_modules/@repo/tsconfig/base.json': JSON.stringify({
        compilerOptions: { customConditions: ['source'] },
      }),
      'app/tsconfig.json': JSON.stringify({ extends: specifier }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'app/tsconfig.json'))).toEqual(['source']);
  });

  it('inherits customConditions from the tsconfig.json of a package', () => {
    const dir = createTempProject({
      'node_modules/@repo/tsconfig/package.json': JSON.stringify({ name: '@repo/tsconfig' }),
      'node_modules/@repo/tsconfig/tsconfig.json': JSON.stringify({
        compilerOptions: { customConditions: ['source'] },
      }),
      'app/tsconfig.json': JSON.stringify({ extends: '@repo/tsconfig' }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'app/tsconfig.json'))).toEqual(['source']);
  });

  it('leaves the files a tsconfig owns as they were when it extends a config in a package', () => {
    const dir = createTempProject({
      'node_modules/@repo/tsconfig/base.json': JSON.stringify({
        compilerOptions: { customConditions: ['source'] },
        include: ['${configDir}/src'],
      }),
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
      'tsconfig.app.json': JSON.stringify({ extends: '@repo/tsconfig/base.json' }),
      'src/Button.tsx': '',
    });

    expect(findTsconfigPathForFile(dir, join(dir, 'src/Button.tsx'))).toBe(
      join(dir, 'tsconfig.app.json')
    );
    expect(getTsconfigCustomConditions(join(dir, 'tsconfig.app.json'))).toEqual(['source']);
  });

  it('lets a leaf override the customConditions it extends', () => {
    const dir = createTempProject({
      'tsconfig.base.json': JSON.stringify({ compilerOptions: { customConditions: ['source'] } }),
      'tsconfig.lib.json': JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: { customConditions: [] },
      }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'tsconfig.lib.json'))).toEqual([]);
  });

  it('takes the last of several extended configs, also when two of them extend the same one', () => {
    const dir = createTempProject({
      'shared.json': JSON.stringify({ compilerOptions: { customConditions: ['shared'] } }),
      'override.json': JSON.stringify({ compilerOptions: { customConditions: ['override'] } }),
      'left.json': JSON.stringify({ extends: ['./shared.json', './override.json'] }),
      'right.json': JSON.stringify({ extends: './shared.json' }),
      'tsconfig.json': JSON.stringify({ extends: ['./left.json', './right.json'] }),
    });

    expect(getTsconfigCustomConditions(join(dir, 'tsconfig.json'))).toEqual(['shared']);
  });

  it('returns no conditions for a tsconfig without any', () => {
    const dir = createTempProject({ 'tsconfig.json': JSON.stringify({ compilerOptions: {} }) });

    expect(getTsconfigCustomConditions(join(dir, 'tsconfig.json'))).toEqual([]);
  });
});

describe('getTsconfigExtendsChain', () => {
  it('collects local and package-resolved extended configs without cycles', () => {
    const dir = createTempProject({
      'node_modules/@repo/tsconfig/pkg.json': JSON.stringify({ compilerOptions: {} }),
      'tsconfig.base.json': JSON.stringify({ extends: '@repo/tsconfig/pkg.json' }),
      'tsconfig.app.json': JSON.stringify({
        extends: ['./tsconfig.base.json', './tsconfig.app.json'],
      }),
    });

    expect(getTsconfigExtendsChain(join(dir, 'tsconfig.app.json'))).toEqual([
      join(dir, 'tsconfig.app.json'),
      join(dir, 'tsconfig.base.json'),
      join(dir, 'node_modules/@repo/tsconfig/pkg.json'),
    ]);
  });
});

function createTempProject(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'storybook-tsconfig-'));
  tempDirs.push(dir);

  for (const [relativePath, content] of Object.entries(files)) {
    const fullPath = join(dir, relativePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, 'utf-8');
  }

  vi.mocked(paths.getProjectRoot).mockReturnValue(dir);
  return dir;
}
