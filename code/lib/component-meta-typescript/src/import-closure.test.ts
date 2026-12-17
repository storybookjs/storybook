import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { runWithDocgenBatchTrace, traceDocgenInput } from 'storybook/internal/common';
import { ProjectFileTracker } from 'storybook/internal/component-meta';

import { dirname, join, normalize } from 'pathe';
import ts from 'typescript';
import type { RawCompilerOptions } from 'typescript-native/sync';

import { createCompilerDocgenTypeScript } from './docgen-typescript.ts';
import {
  type ComparedFiles,
  createLanguageServiceRefreshHost,
  refreshImports,
} from './import-closure.ts';
import { NativeProject } from './native/native-project.ts';
import {
  type NativeTypeScriptModules,
  createNativeDocgenTypeScript,
} from './native/native-typescript.ts';
import { loadTestNativeTypeScriptModules } from './testing.ts';

let nativeModules: NativeTypeScriptModules;
const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

beforeAll(async () => {
  nativeModules = await loadTestNativeTypeScriptModules();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const createTempProject = (files: Record<string, string>) => {
  const dir = normalize(mkdtempSync(join(tmpdir(), 'sb-import-closure-')));
  tempDirs.push(dir);
  const paths: Record<string, string> = {};
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
    paths[rel] = abs;
  }
  return { dir, paths };
};

const writeAndTouch = (filePath: string, content: string, offsetMs = 10_000) => {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, 'utf8');
  const next = new Date(Date.now() + offsetMs);
  utimesSync(filePath, next, next);
};

const createCompilerProject = (dir: string, tsconfigPath: string) => {
  const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  const commandLine = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    dir,
    {},
    tsconfigPath
  );
  const files = new ProjectFileTracker(ts, commandLine, new Map(), (text) =>
    ts.ScriptSnapshot.fromString(text)
  );
  const lsHost: ts.LanguageServiceHost & { hasInvalidatedResolutions(fileName: string): boolean } =
    {
      getCompilationSettings: () => commandLine.options,
      getProjectVersion: () => files.getProjectVersion(),
      getScriptFileNames: () => files.getScriptFileNames(),
      getScriptVersion: (fileName) => files.getScriptVersion(fileName),
      getScriptSnapshot: (fileName) => files.getSnapshot(fileName),
      getCurrentDirectory: () => dir,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,
      fileExists: (fileName) => ts.sys.fileExists(fileName),
      readFile: (fileName, encoding) => ts.sys.readFile(fileName, encoding),
      realpath: ts.sys.realpath?.bind(ts.sys),
      directoryExists: (directoryName) => ts.sys.directoryExists(directoryName),
      getDirectories: (directoryName) => ts.sys.getDirectories(directoryName),
      readDirectory: (dirName, extensions, exclude, include, depth) =>
        ts.sys.readDirectory(dirName, extensions, exclude, include, depth),
      hasInvalidatedResolutions: (fileName) => files.hasInvalidatedResolutions(fileName),
    };
  const service = ts.createLanguageService(lsHost);
  const docgenTs = createCompilerDocgenTypeScript(ts);
  const refreshHost = createLanguageServiceRefreshHost(
    ts,
    service,
    files,
    () => commandLine.options,
    {
      configFileName: tsconfigPath,
      getFileNames: () => commandLine.fileNames,
    }
  );
  cleanups.push(() => service.dispose());

  return {
    refreshHost,
    refresh: (entryFiles: readonly string[], compared?: ComparedFiles) =>
      refreshImports(docgenTs, refreshHost, entryFiles, compared, service),
    readInterfacePropType: (fileName: string, interfaceName: string, propName: string) => {
      const program = service.getProgram();
      const sourceFile = program?.getSourceFile(fileName);
      if (!program || !sourceFile) {
        return undefined;
      }
      const checker = program.getTypeChecker();
      let result: string | undefined;
      ts.forEachChild(sourceFile, (node) => {
        if (ts.isInterfaceDeclaration(node) && node.name.text === interfaceName) {
          const prop = checker.getPropertyOfType(checker.getTypeAtLocation(node), propName);
          if (prop) {
            result = checker.typeToString(
              checker.getTypeOfSymbolAtLocation(prop, node),
              node,
              ts.TypeFormatFlags.InTypeAlias
            );
          }
        }
      });
      return result;
    },
  };
};

class TestNativeProject extends NativeProject {
  refresh(entryFiles: readonly string[], compared?: ComparedFiles): void {
    this.refreshImports(entryFiles, compared);
  }

  readInterfacePropType(
    fileName: string,
    interfaceName: string,
    propName: string
  ): string | undefined {
    try {
      const checker = this.getChecker();
      const sourceFile = this.getSourceFile(fileName);
      if (!sourceFile) {
        return undefined;
      }
      let result: string | undefined;
      this.typescript.forEachChild(sourceFile, (node) => {
        if (this.typescript.isInterfaceDeclaration(node) && node.name.text === interfaceName) {
          const prop = checker.getPropertyOfType(checker.getTypeAtLocation(node), propName);
          if (prop) {
            result = checker.typeToString(
              checker.getTypeOfSymbolAtLocation(prop, node),
              node,
              this.typescript.TypeFormatFlags.InTypeAlias
            );
          }
        }
      });
      return result;
    } finally {
      this.typescript.releaseSourceFiles();
    }
  }
}

const createNativeProject = (dir: string, tsconfigPath: string) => {
  const api = new nativeModules.sync.API({ cwd: dir });
  const nativeTs = createNativeDocgenTypeScript(nativeModules, api);
  const { fileNames, options, projectReferences } = api.parseConfigFile(tsconfigPath);
  const project = new TestNativeProject(
    api,
    nativeTs,
    {
      fileNames: [...fileNames],
      options: options as RawCompilerOptions,
      projectReferences,
    },
    tsconfigPath
  );
  cleanups.push(() => {
    project.dispose();
    api.close();
  });
  return project;
};

const unionMembers = (typeString: string | undefined) =>
  typeString
    ?.split('|')
    .map((member) => member.trim())
    .sort();

describe('refreshImports and recordImportTrace edge cases', () => {
  it('retries newly created .json (resolveJsonModule) and .d.css.ts (allowArbitraryExtensions) while keeping unresolved non-code assets and bundler queries cacheable', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          strict: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          resolveJsonModule: true,
          allowArbitraryExtensions: true,
        },
        include: ['src/**/*'],
      }),
      'src/Button.ts': [
        "import data from './data.json';",
        "import styles from './styles.css';",
        "import icon from './icon.svg';",
        "import raw from './template.handlebars?raw';",
        'export interface ButtonProps {',
        '  label: typeof data.label;',
        '  className: typeof styles.root;',
        '}',
        'export const unused = [icon, raw];',
      ].join('\n'),
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const resolveSpy = vi.spyOn(project.refreshHost, 'resolve');
    const input = { id: 'button' };

    // Before `data.json` or `styles.d.css.ts` exist, unresolved non-code assets do not block caching,
    // and bundler `?raw` queries are never probed through `host.resolve`.
    const before = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });
    expect(before.trace.inputs.get(input)?.uncacheable).toBe(false);
    expect(resolveSpy.mock.calls.map(([spec]) => spec.text)).not.toContain(
      './template.handlebars?raw'
    );

    // Create `data.json` and `styles.d.css.ts` after the first extraction: `retryFailedImports`
    // must probe `.json` and `.css` specifiers, pull both into the program, and trace them.
    const dataJson = join(dir, 'src/data.json');
    const stylesDts = join(dir, 'src/styles.d.css.ts');
    writeFileSync(dataJson, JSON.stringify({ label: 'hello' }), 'utf8');
    writeFileSync(stylesDts, 'export declare const root: string;\n', 'utf8');

    const after = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });
    expect(after.trace.inputs.get(input)?.uncacheable).toBe(false);
    expect(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'label')).toBe(
      'string'
    );
    expect(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'className')).toBe(
      'string'
    );
    const projectTrace = [...after.trace.projects.values()][0];
    expect(projectTrace?.files.get(paths['src/Button.ts'])?.imports).toEqual(
      expect.arrayContaining([dataJson, stylesDts])
    );
    expect(projectTrace?.files.has(dataJson)).toBe(true);
    expect(projectTrace?.files.has(stylesDts)).toBe(true);
  });

  it('marks every input in a batch uncacheable when a local ambient .d.ts root has a missing import, without tainting unrelated inputs when ambient roots are clean', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/global.d.ts':
        "import type { Missing } from './missing';\nexport type Global = Missing;\n",
      'src/Button.ts': 'export interface ButtonProps { label: string }\n',
      'src/Card.ts': 'export interface CardProps { title: string }\n',
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const buttonInput = { id: 'button' };
    const cardInput = { id: 'card' };
    const compared: ComparedFiles = new Map();

    const brokenBatch = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(buttonInput, () =>
        project.refresh([paths['src/Button.ts']], compared)
      );
      await traceDocgenInput(cardInput, () => project.refresh([paths['src/Card.ts']], compared));
    });

    expect(brokenBatch.trace.inputs.get(buttonInput)?.uncacheable).toBe(true);
    expect(brokenBatch.trace.inputs.get(cardInput)?.uncacheable).toBe(true);

    // Fix `global.d.ts`, break only `Button.ts`: `Button` is uncacheable while `Card` stays cacheable.
    writeAndTouch(
      paths['src/global.d.ts'],
      'declare global { type Brand = string; }\nexport {};\n'
    );
    writeAndTouch(
      paths['src/Button.ts'],
      "import type { Nope } from './nope';\nexport interface ButtonProps { label: Nope }\n"
    );
    const cleanAmbientCompared: ComparedFiles = new Map();
    const partialBatch = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(buttonInput, () =>
        project.refresh([paths['src/Button.ts']], cleanAmbientCompared)
      );
      await traceDocgenInput(cardInput, () =>
        project.refresh([paths['src/Card.ts']], cleanAmbientCompared)
      );
    });

    expect(partialBatch.trace.inputs.get(buttonInput)?.uncacheable).toBe(true);
    expect(partialBatch.trace.inputs.get(cardInput)?.uncacheable).toBe(false);
  });

  it('walks transitive /// <reference> and import dependencies of resolved non-module scripts instead of recording empty imports', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/deep-types.ts': 'declare var __DEEP__: string;\n',
      'src/global-types.ts':
        '/// <reference path="./deep-types.ts" />\ndeclare var __GLOBAL__: number;\n',
      'src/setup.ts': '/// <reference path="./global-types.ts" />\nconst sideEffect = 1;\n',
      'src/Button.ts': "import './setup';\nexport interface ButtonProps { label: string }\n",
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const input = { id: 'button' };

    const { trace } = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });

    expect(trace.inputs.get(input)?.uncacheable).toBe(false);
    const projectTrace = [...trace.projects.values()][0];
    expect(projectTrace?.files.get(paths['src/Button.ts'])?.imports).toContain(
      paths['src/setup.ts']
    );
    expect(projectTrace?.files.get(paths['src/setup.ts'])?.imports).toContain(
      paths['src/global-types.ts']
    );
    expect(projectTrace?.files.get(paths['src/global-types.ts'])?.imports).toContain(
      paths['src/deep-types.ts']
    );
    expect(projectTrace?.files.get(paths['src/deep-types.ts'])).toEqual({
      mtimeMs: statSync(paths['src/deep-types.ts']).mtimeMs,
      size: statSync(paths['src/deep-types.ts']).size,
      imports: [],
    });
  });

  it('refreshes transitive /// <reference> dependencies of side-effect-imported scripts on a warm project', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/global-types.ts': "type ScriptTone = 'primary' | 'secondary';\n",
      'src/setup.ts': '/// <reference path="./global-types.ts" />\nconst init = true;\n',
      'src/Button.ts': "import './setup';\nexport interface ButtonProps { tone: ScriptTone }\n",
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const input = { id: 'button' };

    const first = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });
    expect(first.trace.inputs.get(input)?.uncacheable).toBe(false);
    expect(
      unionMembers(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'tone'))
    ).toEqual(['"primary"', '"secondary"']);

    // Edit `global-types.ts` reached only through the non-module script `setup.ts` without watcher notifications.
    writeAndTouch(
      paths['src/global-types.ts'],
      "type ScriptTone = 'primary' | 'secondary' | 'danger';\n"
    );

    const second = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });
    expect(second.trace.inputs.get(input)?.uncacheable).toBe(false);
    expect(
      unionMembers(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'tone'))
    ).toEqual(['"danger"', '"primary"', '"secondary"']);
  });

  it('propagates uncacheable status across a batch through non-module scripts with missing imports', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/setup.ts': "type Bad = import('./missing-script-dep').Foo;\n",
      'src/shared.ts': "import './setup';\nexport const shared = 1;\n",
      'src/Button.ts': "import { shared } from './shared';\nexport const b = shared;\n",
      'src/Card.ts': "import { shared } from './shared';\nexport const c = shared;\n",
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const buttonInput = { id: 'button' };
    const cardInput = { id: 'card' };
    const compared: ComparedFiles = new Map();

    const { trace } = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(buttonInput, () =>
        project.refresh([paths['src/Button.ts']], compared)
      );
      await traceDocgenInput(cardInput, () => project.refresh([paths['src/Card.ts']], compared));
    });

    expect(trace.inputs.get(buttonInput)?.uncacheable).toBe(true);
    expect(trace.inputs.get(cardInput)?.uncacheable).toBe(true);
  });

  it.each([
    ['compiler', createCompilerProject],
    ['native', createNativeProject],
  ] as const)(
    'refreshes edited unimported ambient .d.ts roots on a warm %s project without watcher notifications',
    async (_api, createProject) => {
      const { dir, paths } = createTempProject({
        'tsconfig.json': JSON.stringify({
          compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
          include: ['src/**/*'],
        }),
        'src/global.d.ts': "declare global { type BrandColor = 'blue' | 'red'; }\nexport {};\n",
        'src/Button.ts': 'export interface ButtonProps { color: BrandColor }\n',
      });
      const project = createProject(dir, paths['tsconfig.json']);
      const input = { id: 'button' };

      const first = await runWithDocgenBatchTrace(async () => {
        await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
      });
      expect(first.trace.inputs.get(input)?.uncacheable).toBe(false);
      expect(
        unionMembers(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'color'))
      ).toEqual(['"blue"', '"red"']);

      // Edit the unimported ambient `.d.ts` file without calling `onFilesChanged`.
      writeAndTouch(
        paths['src/global.d.ts'],
        "declare global { type BrandColor = 'blue' | 'red' | 'green'; }\nexport {};\n"
      );

      const second = await runWithDocgenBatchTrace(async () => {
        await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
      });
      expect(second.trace.inputs.get(input)?.uncacheable).toBe(false);
      expect(
        unionMembers(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'color'))
      ).toEqual(['"blue"', '"green"', '"red"']);
      const projectTrace = [...second.trace.projects.values()][0];
      expect(projectTrace?.files.get(paths['src/global.d.ts'])?.mtimeMs).toBe(
        statSync(paths['src/global.d.ts']).mtimeMs
      );
    }
  );

  it('tracks ambient .d.ts mtimes on NativeProject construction so edits before the first refresh are not missed', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/global.d.ts': "declare global { type BrandColor = 'blue' | 'red'; }\nexport {};\n",
      'src/Button.ts': 'export interface ButtonProps { color: BrandColor }\n',
    });
    const project = createNativeProject(dir, paths['tsconfig.json']);

    // Edit `global.d.ts` right after project construction (before any `refreshImports` call),
    // with an mtime still earlier than `createdAt` (simulating coarse FS mtime granularity).
    const pastMtime = new Date(Date.now() - 5_000);
    writeFileSync(
      paths['src/global.d.ts'],
      "declare global { type BrandColor = 'blue' | 'red' | 'green'; }\nexport {};\n",
      'utf8'
    );
    utimesSync(paths['src/global.d.ts'], pastMtime, pastMtime);

    const input = { id: 'button' };
    const { trace } = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () => project.refresh([paths['src/Button.ts']]));
    });

    expect(trace.inputs.get(input)?.uncacheable).toBe(false);
    expect(
      unionMembers(project.readInterfacePropType(paths['src/Button.ts'], 'ButtonProps', 'color'))
    ).toEqual(['"blue"', '"green"', '"red"']);
  });

  it('marks an input uncacheable when a TypeScript entry file is missing from the program', async () => {
    const { dir, paths } = createTempProject({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' },
        include: ['src/**/*'],
      }),
      'src/Button.ts': 'export interface ButtonProps { label: string }\n',
    });
    const project = createCompilerProject(dir, paths['tsconfig.json']);
    const missingTsEntry = join(dir, 'outside/Ghost.ts');
    const input = { id: 'button' };

    const { trace } = await runWithDocgenBatchTrace(async () => {
      await traceDocgenInput(input, () =>
        project.refresh([paths['src/Button.ts'], missingTsEntry])
      );
    });

    expect(trace.inputs.get(input)?.uncacheable).toBe(true);
  });
});
