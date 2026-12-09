import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { basename, dirname, join, relative } from 'pathe';
import picocolors from 'picocolors';
import type { Plugin } from 'rolldown';
import { x } from 'tinyexec';
import type TS from 'typescript';

import type { BuildEntries } from './entry-utils.ts';
import { createPackageMatcher, getExternal } from './entry-utils.ts';

const DIR_CODE = join(import.meta.dirname, '..', '..', '..', 'code');
const DIR_ROOT = join(DIR_CODE, '..');

const require = createRequire(import.meta.url);

let typescript: typeof TS | undefined;
// `require` skips the ESM loader's module-format detection and export lexing of this 9 MB
// CommonJS file, which is most of what `import` costs.
const getTypeScript = () => (typescript ??= require('typescript') as typeof TS);

const DTS_EXCLUDES = [
  '**/*.test.*',
  '**/*.spec.*',
  '**/*.stories.*',
  '**/*.mockdata.*',
  '**/__*/**',
  '**/node_modules/**',
];

/**
 * Resolve a tsconfig chain (following `extends`) and return merged compilerOptions.
 * Strips JSON comments and trailing commas before parsing.
 */
async function resolveTsconfigCompilerOptions(tsconfigPath: string): Promise<Record<string, any>> {
  const raw = await readFile(tsconfigPath, 'utf8');
  const stripped = raw.replace(/\/\/.*$/gm, '').replace(/,\s*([\]}])/g, '$1');
  const parsed = JSON.parse(stripped);

  let base: Record<string, any> = {};
  if (parsed.extends) {
    const parentPath = join(tsconfigPath, '..', parsed.extends);
    base = await resolveTsconfigCompilerOptions(parentPath);
  }

  return { ...base, ...parsed.compilerOptions };
}

const RE_DTS_IMPORTER = /\.d\.[cm]?ts(?:\?|$)/;

/**
 * The plugin's default 'oxc' resolver does not fall back to DefinitelyTyped
 * `@types/*` packages for untyped dependencies and ignores `typesVersions`
 * (see sxzz/rolldown-plugin-dts#130, oxc-project/oxc-resolver#549). Types
 * that must be inlined (e.g. `@babel/*`) would silently stay external or be
 * inlined from the wrong file (`index-legacy.d.ts`). This pre-resolver fixes
 * exactly those cases: bare, non-external specifiers imported from a .d.ts
 * context are resolved with TypeScript's own module resolution, which handles
 * both `@types/*` fallback and `typesVersions`. Everything else falls through
 * to the plugin's fast Rust resolver.
 */
const TEXT_ASSET_STUB_ID = '\0text-asset-stub.d.ts';

/**
 * The JS bundler inlines `.md`/`.html` imports as strings (see the esbuild
 * `loader` option in generate-bundle), so in the type surface such imports
 * collapse to `string`.
 */
function createTextAssetStubPlugin(): Plugin {
  return {
    name: 'text-asset-stub',
    resolveId(source) {
      if (source.endsWith('.md') || source.endsWith('.html')) {
        return TEXT_ASSET_STUB_ID;
      }
      return null;
    },
    load(id) {
      if (id === TEXT_ASSET_STUB_ID) {
        return 'declare const content: string;\nexport default content;\n';
      }
      return null;
    },
  };
}

const RUNTIME_HELPERS = new Set(['__exportAll', '__reExport']);
const RE_NAMED_BINDINGS = /\b(import|export)\s*(type\s*)?\{([^}]*)\}(\s*from\s*["'][^"']+["'])?;?/g;

/**
 * rolldown-plugin-dts leaves the names of rolldown's runtime helpers in a declaration chunk when the
 * runtime shares that chunk with declarations: it drops the helper's code but keeps
 * `export { __exportAll as X }`, and its importers keep `import { X as __exportAll }` among other
 * names. tsc then fails on the chunk with "Cannot find name '__exportAll'". Up to 0.30.5 it drops
 * only an import of nothing but helpers. Declarations never use the helpers, so this takes their
 * names out of every import and export list.
 */
export function dropRuntimeHelperBindings(code: string): string {
  return code.replace(RE_NAMED_BINDINGS, (statement, keyword, typeOnly = '', list, from = '') => {
    const specifiers = list
      .split(',')
      .map((specifier: string) => specifier.trim())
      .filter(Boolean);
    const kept = specifiers.filter(
      (specifier: string) =>
        !specifier.split(/\s+as\s+/).some((name) => RUNTIME_HELPERS.has(name.trim()))
    );
    if (kept.length === specifiers.length) {
      return statement;
    }
    if (kept.length === 0) {
      // An empty export list keeps the file a module, so its declarations do not become global.
      return keyword === 'export' && !from ? 'export {};' : '';
    }
    return `${keyword} ${typeOnly}{ ${kept.join(', ')} }${from};`;
  });
}

function createRuntimeHelperBindingsPlugin(): Plugin {
  return {
    name: 'drop-runtime-helper-bindings',
    renderChunk(code, chunk) {
      if (
        !RE_DTS_IMPORTER.test(chunk.fileName) ||
        ![...RUNTIME_HELPERS].some((helper) => code.includes(helper))
      ) {
        return null;
      }
      return dropRuntimeHelperBindings(code);
    },
  };
}

/**
 * rolldown-plugin-dts only bundles ES module declarations, but some dependencies whose types are
 * inlined ship CommonJS-style ones: `declare namespace X { ... }`, merged with a `declare const X`,
 * exported with `export = X` (e.g. `@testing-library/jest-dom/matchers`). This rewrites `export = X`
 * into a default export of `X` plus a named type export for every type declared in the namespace,
 * which is how TypeScript lets ES modules import them. Returns `null` for any other shape.
 */
export function convertCommonJsNamespaceDeclaration(fileName: string, code: string): string | null {
  const ts = getTypeScript();
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true);
  const exportAssignment = sourceFile.statements.find(
    (statement): statement is TS.ExportAssignment =>
      ts.isExportAssignment(statement) &&
      statement.isExportEquals === true &&
      ts.isIdentifier(statement.expression)
  );
  if (!exportAssignment) {
    return null;
  }
  const name = (exportAssignment.expression as TS.Identifier).text;
  const namespace = sourceFile.statements.find(
    (statement): statement is TS.ModuleDeclaration =>
      ts.isModuleDeclaration(statement) &&
      ts.isIdentifier(statement.name) &&
      statement.name.text === name &&
      statement.body !== undefined &&
      ts.isModuleBlock(statement.body)
  );
  if (!namespace) {
    return null;
  }

  const typeExports = (namespace.body as TS.ModuleBlock).statements.flatMap((statement) => {
    if (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) {
      return [];
    }
    const typeName = statement.name.text;
    const parameters = statement.typeParameters ?? [];
    const declared = parameters.length
      ? `<${parameters.map((parameter) => parameter.getText(sourceFile)).join(', ')}>`
      : '';
    const applied = parameters.length
      ? `<${parameters.map((parameter) => parameter.name.text).join(', ')}>`
      : '';
    return [`export type ${typeName}${declared} = ${name}.${typeName}${applied};`];
  });

  return [
    code.slice(0, exportAssignment.getStart(sourceFile)),
    `export { ${name} as default };`,
    ...typeExports,
    code.slice(exportAssignment.getEnd()),
  ].join('\n');
}

function createDependencyDeclarationTransformPlugin(
  transform: NonNullable<BuildEntries['transformDependencyDeclaration']>
): Plugin {
  return {
    name: 'storybook:dts-dependency-transform',
    load: {
      order: 'pre',
      async handler(rawId) {
        const id = rawId.split('?')[0];
        if (!RE_DTS_IMPORTER.test(id) || !/[\\/]node_modules[\\/]/.test(id)) {
          return null;
        }
        return transform({ id, code: await readFile(id, 'utf8') });
      },
    },
  };
}

function createTypesFallbackResolverPlugin(isExternal: (id: string) => boolean): Plugin {
  const ts = getTypeScript();
  const cache = new Map<string, string | null>();
  const compilerOptions: TS.CompilerOptions = {
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
  };

  return {
    name: 'storybook:dts-types-fallback-resolver',
    resolveId: {
      order: 'pre',
      handler(id, importer) {
        if (!importer || !RE_DTS_IMPORTER.test(importer.split('?')[0])) {
          return undefined;
        }
        if (id.startsWith('.') || id.startsWith('/') || id.startsWith('\0') || isExternal(id)) {
          return undefined;
        }
        const importerPath = importer.split('?')[0];
        const key = `${dirname(importerPath)}\n${id}`;
        let resolved = cache.get(key);
        if (resolved === undefined) {
          const { resolvedModule } = ts.resolveModuleName(
            id,
            importerPath,
            compilerOptions,
            ts.sys
          );
          resolved =
            resolvedModule && /\.d\.[cm]?ts$/.test(resolvedModule.resolvedFileName)
              ? resolvedModule.resolvedFileName
              : null;
          cache.set(key, resolved);
        }
        return resolved ?? undefined;
      },
    },
  };
}

/** Compiler options shared by both declaration emitters (TS 6 API and TS 7 CLI). */
function dtsEmitCompilerOptions(outDir: string) {
  return {
    noEmit: false,
    noCheck: true,
    declaration: true,
    emitDeclarationOnly: true,
    declarationMap: false,
    sourceMap: false,
    composite: false,
    incremental: false,
    skipLibCheck: true,
    noEmitOnError: false,
    stripInternal: true,
    // Source files import with explicit .ts extensions; emitted d.ts must
    // reference .js so that consumers (and the bundling pass) resolve them.
    allowImportingTsExtensions: true,
    rewriteRelativeImportExtensions: true,
    outDir,
    rootDir: DIR_ROOT,
  } satisfies TS.CompilerOptions;
}

/**
 * Handwritten declaration files (e.g. `typings.d.ts`) are program inputs, not
 * outputs, so tsc does not place them in outDir; copy them so that
 * side-effect imports like `import './typings.d.ts'` resolve in the tree.
 */
function copyHandwrittenDeclarations(fileNames: readonly string[], outDir: string): void {
  const ts = getTypeScript();
  for (const fileName of fileNames) {
    if (/\.d\.[cm]?ts$/.test(fileName)) {
      const target = join(outDir, relative(DIR_ROOT, fileName));
      ts.sys.writeFile(target, ts.sys.readFile(fileName) ?? '');
    }
  }
}

function parseWrapperTsconfig(wrapperTsconfig: string): TS.ParsedCommandLine {
  const ts = getTypeScript();
  const parsed = ts.getParsedCommandLineOfConfigFile(wrapperTsconfig, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  if (!parsed) {
    throw new Error(`Unable to parse ${wrapperTsconfig}`);
  }
  return parsed;
}

/**
 * Emit declarations for the whole package (plus any cross-package sources it
 * imports) with a single `program.emit()` call into `outDir`, mirroring the
 * repo structure (`rootDir` is the repo root).
 *
 * Doing the emit ourselves, up front, is what makes the output deterministic:
 * TypeScript's declaration emit is check-order-dependent (type aliases flap
 * between the alias and its expansion depending on which files were checked
 * first), so letting the dts plugin emit per module in rolldown's concurrent
 * load order produces byte-different output across runs.
 */
function emitPackageDeclarations(wrapperTsconfig: string, outDir: string): void {
  const ts = getTypeScript();
  const parsed = parseWrapperTsconfig(wrapperTsconfig);

  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: {
      ...parsed.options,
      ...dtsEmitCompilerOptions(outDir),
    },
  });

  let written = 0;
  const result = program.emit(undefined, (fileName, text, writeByteOrderMark) => {
    written++;
    ts.sys.writeFile(fileName, text, writeByteOrderMark);
  });
  const errors = result.diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length > 0) {
    console.error(
      ts.formatDiagnostics(errors, {
        getCurrentDirectory: () => DIR_ROOT,
        getCanonicalFileName: (fileName) => fileName,
        getNewLine: () => ts.sys.newLine,
      })
    );
    throw new Error(`Declaration emit reported ${errors.length} error(s) for ${wrapperTsconfig}`);
  }
  // `emitSkipped` is unreliable with `noCheck` (it reports true even though
  // every file was written), so gate on actual output instead.
  if (written === 0) {
    throw new Error(`Declaration emit produced no output for ${wrapperTsconfig}`);
  }

  copyHandwrittenDeclarations(parsed.fileNames, outDir);
}

// The package's `exports` map only exposes the new API entry points, so resolve the package root
// via package.json and use the helper behind its tsc launcher to locate the native binary, which
// then runs without an intermediate node process.
async function resolveNativeTscPath(): Promise<string> {
  const packageRoot = dirname(require.resolve('typescript-native/package.json'));
  const { default: getExePath } = await import(
    pathToFileURL(join(packageRoot, 'lib', 'getExePath.js')).href
  );
  return getExePath();
}

/**
 * Like `Promise.all`, but waits for every operation to settle before rethrowing the first failure,
 * so the `finally` cleanup never deletes files a still-running native emit reads or writes.
 */
async function allSettledOrThrow<T extends readonly unknown[]>(
  values: T
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  const results = await Promise.allSettled(values);
  const rejected = results.find((result) => result.status === 'rejected');
  if (rejected) {
    throw rejected.reason;
  }
  return results.map((result) => (result as PromiseFulfilledResult<unknown>).value) as {
    -readonly [K in keyof T]: Awaited<T[K]>;
  };
}

/**
 * Same contract as `emitPackageDeclarations`, but the emit runs on the
 * TypeScript 7 native compiler (the `typescript-native` npm alias). TS 7
 * ships no JS compiler API, so the emit options are written into a dedicated
 * tsconfig and the emit is one `tsc -p` child process — still a single
 * whole-program pass over the package, like the TS 6 path.
 */
async function emitPackageDeclarationsNative(
  tscPath: string,
  emitTsconfig: string,
  wrapperTsconfig: string,
  outDir: string
): Promise<void> {
  // Spawned before anything else is awaited, so the esbuild bundle, the TypeScript load and the
  // config parse all overlap with the emit.
  const emit = x(tscPath, ['--project', emitTsconfig, '--pretty', 'false']);
  let fileNames: readonly string[];
  try {
    ({ fileNames } = parseWrapperTsconfig(wrapperTsconfig));
  } catch (error) {
    emit.kill();
    await Promise.allSettled([emit]);
    throw error;
  }
  const result = await emit;
  if (result.exitCode !== 0) {
    console.error(`${result.stdout}${result.stderr}`);
    throw new Error(
      `Native declaration emit failed for ${emitTsconfig} (exit code ${result.exitCode})`
    );
  }
  const emitted = getTypeScript().sys.readDirectory(outDir, ['.d.ts', '.d.mts', '.d.cts']);
  if (emitted.length === 0) {
    throw new Error(`Native declaration emit produced no output for ${emitTsconfig}`);
  }

  copyHandwrittenDeclarations(fileNames, outDir);
}

/** Maps each export of the package at `cwd` that has a `code` condition to that source file. */
async function selfReferencePaths(cwd: string): Promise<Record<string, string[]>> {
  const { name, exports } = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8')) as {
    name: string;
    exports?: unknown;
  };
  if (!exports || typeof exports !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(exports).flatMap(([subpath, target]) => {
      const code = (target as { code?: unknown } | null)?.code;
      return typeof code === 'string' ? [[join(name, subpath), [join(cwd, code)]]] : [];
    })
  );
}

export async function generateTypesFiles(
  cwd: string,
  data: BuildEntries,
  options?: { tsgo?: boolean; resolver?: 'oxc' | 'tsc' | 'hybrid' }
) {
  const DIR_REL = relative(DIR_CODE, cwd);

  const dtsBuildEntries = Object.values(data.entries)
    .flat()
    .filter((entry) => entry.dts !== false);
  const dtsEntries = dtsBuildEntries.map((e) => e.entryPoint);

  if (dtsEntries.length === 0) {
    return;
  }

  const { typesExternal: external } = await getExternal(cwd);

  const externalFn = createPackageMatcher(external, sep);

  // ./src/client-logger/index.ts -> client-logger/index
  const entryName = (entryPoint: string) =>
    entryPoint.replace(/^\.\/src\//, '').replace(/\.tsx?$/, '');

  // Build entry map: { 'client-logger/index': '/absolute/path/src/client-logger/index.ts', ... }
  const entryMap: Record<string, string> = {};
  for (const entry of dtsEntries) {
    entryMap[entryName(entry)] = join(cwd, entry);
  }

  // Portable entries leave the shared pass: bundled alone, everything outside the entry's own
  // external allowlist inlines into one flat file instead of importing shared type chunks (see
  // BuildEntry.portable).
  const portableByName = new Map(
    dtsBuildEntries
      .filter((entry) => entry.portable)
      .map((entry) => [entryName(entry.entryPoint), entry.portable!])
  );

  // The dts plugin and tsgo derive rootDir from path.dirname(tsconfig).
  // When rootDir is the package dir, declarations for cross-package imports
  // would be emitted next to their source files. Fix: create a temporary
  // tsconfig at the repo root so rootDir covers the entire monorepo. Use a
  // per-package filename to avoid races when NX compiles packages in parallel.
  const wrapperTsconfig = join(DIR_ROOT, `tsconfig.dts-tmp-${basename(cwd)}.json`);
  const packageTsconfig = join(cwd, 'tsconfig.json');

  const useTsgo = options?.tsgo ?? false;
  const resolver = options?.resolver ?? 'hybrid';

  const include = [`${relative(DIR_ROOT, cwd)}/src/**/*`];
  const exclude = DTS_EXCLUDES;

  // tsgo removed support for `baseUrl`, and ts.getParsedCommandLineOfConfigFile
  // needs concrete options anyway: resolve the tsconfig chain and write a flat
  // config.
  const compilerOptions = await resolveTsconfigCompilerOptions(packageTsconfig);
  delete compilerOptions.baseUrl;
  // tsc emits no declarations for sources it first reaches through node_modules, which is where
  // the `code` condition sends workspace imports. Other packages resolve to their built `types`;
  // the package's own exports map straight to its sources.
  compilerOptions.customConditions = compilerOptions.customConditions?.filter(
    (condition: string) => condition !== 'code'
  );
  compilerOptions.paths = { ...compilerOptions.paths, ...(await selfReferencePaths(cwd)) };
  await writeFile(
    wrapperTsconfig,
    JSON.stringify({
      compilerOptions,
      include,
      exclude,
    })
  );

  // Pre-emitted declarations land here and are bundled from there; the
  // directory never ships (removed in `finally`).
  const emitDir = join(cwd, '.dts-emit');

  // TS 7 has no JS compiler API, so its emit options cannot be passed
  // programmatically; write them into a second temporary tsconfig instead.
  const emitTsconfig = join(DIR_ROOT, `tsconfig.dts-tmp-${basename(cwd)}-emit.json`);

  try {
    let nativeEmit: Promise<void> | undefined;
    if (useTsgo) {
      const [tscPath] = await Promise.all([
        resolveNativeTscPath(),
        writeFile(
          emitTsconfig,
          JSON.stringify({
            compilerOptions: { ...compilerOptions, ...dtsEmitCompilerOptions(emitDir) },
            include,
            exclude,
          })
        ),
      ]);
      nativeEmit = emitPackageDeclarationsNative(tscPath, emitTsconfig, wrapperTsconfig, emitDir);
    } else {
      emitPackageDeclarations(wrapperTsconfig, emitDir);
    }
    const [, { rolldown }, { dts }] = await allSettledOrThrow([
      nativeEmit,
      import('rolldown'),
      import('rolldown-plugin-dts'),
    ]);

    if (data.transformEmittedDeclarations) {
      const packageJson = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8')) as {
        name: string;
      };
      data.transformEmittedDeclarations({ emitDir, packageName: packageJson.name });
    }

    const input: Record<string, string> = Object.fromEntries(
      Object.entries(entryMap).map(([name, sourcePath]) => [
        name,
        join(emitDir, relative(DIR_ROOT, sourcePath)).replace(/\.tsx?$/, '.d.ts'),
      ])
    );

    const sharedInput = Object.fromEntries(
      Object.entries(input).filter(([name]) => !portableByName.has(name))
    );
    const portableInputs = Object.entries(input)
      .filter(([name]) => portableByName.has(name))
      .map(([name, emitted]) => ({
        input: { [name]: emitted },
        allowedExternal: portableByName.get(name)!.external,
      }));

    const bundleDts = async (
      bundleInput: Record<string, string>,
      isExternal: (id: string) => boolean
    ) => {
      const out = await rolldown({
        input: bundleInput,
        external: isExternal,
        plugins: [
          createTextAssetStubPlugin(),
          ...(data.transformDependencyDeclaration
            ? [createDependencyDeclarationTransformPlugin(data.transformDependencyDeclaration)]
            : []),
          ...(resolver === 'hybrid' ? [createTypesFallbackResolverPlugin(isExternal)] : []),
          dts({
            cwd,
            tsconfig: wrapperTsconfig,
            dtsInput: true,
            emitDtsOnly: true,
            resolver: resolver === 'tsc' ? 'tsc' : 'oxc',
          }),
          // After dts, whose renderChunk writes the declarations this cleans.
          createRuntimeHelperBindingsPlugin(),
        ],
        logLevel: 'warn',
      });

      const { output } = await out.write({
        dir: join(cwd, 'dist'),
        format: 'es',
        // Name shared chunks purely by content hash: the default `[name]-[hash]`
        // inherits a base name from whichever module rolldown happens to pick,
        // which varies across runs and would make the output non-deterministic.
        chunkFileNames: 'chunk-[hash].js',
      });
      return output;
    };

    // A portable pass bundles with the package-wide externals plus the entry's allowlist: an
    // external that nothing in the kept types references is tree-shaken from the output, so the
    // flat file ends up importing only what its closure genuinely uses — which the entry's
    // producer-side guard then asserts is exactly the allowlist.
    const portableExternalFn = (allowed: string[]) =>
      createPackageMatcher([...external, ...allowed], sep);

    const outputs = [
      ...(Object.keys(sharedInput).length > 0 ? [await bundleDts(sharedInput, externalFn)] : []),
      // One isolated pass per portable entry, so nothing is shared between it and the rest.
      ...(await Promise.all(
        portableInputs.map(({ input: portableInput, allowedExternal }) =>
          bundleDts(portableInput, portableExternalFn(allowedExternal))
        )
      )),
    ];

    // Everything meaningful in this build is a .d.ts file; rolldown still
    // emits its runtime helper chunk as plain JS, which nothing references.
    // Only touch our own chunk namespace: the JS bundle writes real entry
    // files into the same dist directory in parallel.
    await Promise.all(
      outputs
        .flat()
        .filter((chunk) => /^chunk-[^/]+\.js$/.test(chunk.fileName))
        .map((chunk) => rm(join(cwd, 'dist', chunk.fileName), { force: true }))
    );
  } finally {
    await Promise.all([
      rm(wrapperTsconfig, { force: true }),
      rm(emitTsconfig, { force: true }),
      rm(emitDir, { recursive: true, force: true }),
    ]);
  }

  if (!process.env.CI) {
    for (const entry of dtsEntries) {
      console.log('Generated types for', picocolors.cyan(join(DIR_REL, entry)));
    }
  }
}
