import { isInNodeModules } from 'storybook/internal/common';
import {
  type ComponentMetaProjectBase,
  type FileChange,
  filterSourceFilePaths,
} from 'storybook/internal/component-meta';
import { logger } from 'storybook/internal/node-logger';

import type * as ts from 'typescript';
import { dirname, join, normalize } from 'pathe';

import type { ManifestPackage } from '../manifest/types.ts';
import type { GeneratorAdapter } from './generator.ts';

interface FileImports {
  mtime: number | undefined;
  imports: string[];
}

export class GeneratorProject implements ComponentMetaProjectBase {
  private readonly importsByFile = new Map<string, FileImports>();
  // By root paths, with the import record of every file those roots import. A file that changed
  // gets a new record, so the manifest is of the sources as they are while each record is the same.
  private readonly manifestsByRoots = new Map<
    string,
    { files: (FileImports | undefined)[]; manifest: ManifestPackage }
  >();
  private rootsStale = false;
  private revisionCount = 0;

  constructor(
    private readonly typescript: typeof ts,
    private readonly generator: GeneratorAdapter,
    private commandLine: ts.ParsedCommandLine,
    public readonly configFileName: string | undefined,
    private readonly getCommandLineFn?: () => ts.ParsedCommandLine
  ) {}

  /** Moves on every file event or new root, so callers can tell whether a cached miss is still valid. */
  get revision(): number {
    return this.revisionCount;
  }

  getCommandLine(): ts.ParsedCommandLine {
    if (this.rootsStale && this.getCommandLineFn) {
      this.commandLine = this.getCommandLineFn();
    }
    this.rootsStale = false;
    return this.commandLine;
  }

  rootFileNames(): string[] {
    return this.getCommandLine().fileNames;
  }

  hasSourceFile(fileName: string): boolean {
    const normalized = normalize(fileName);
    return this.importsByFile.has(normalized) || this.rootFileNames().includes(normalized);
  }

  ensureFiles(fileNames: string[]): void {
    for (const fileName of fileNames.map(normalize)) {
      if (!this.commandLine.fileNames.includes(fileName)) {
        this.commandLine.fileNames.push(fileName);
        this.revisionCount++;
      }
    }
  }

  getSourceFilePaths(): string[] {
    return filterSourceFilePaths([
      ...new Set([...this.rootFileNames(), ...this.importsByFile.keys()]),
    ]);
  }

  onFilesChanged(changes: FileChange[]): void {
    for (const { filePath, type } of changes) {
      if (type === 'changed') {
        this.importsByFile.delete(normalize(filePath));
        continue;
      }
      // A created or deleted file can change how any import resolves.
      this.importsByFile.clear();
      this.rootsStale = true;
    }
    this.revisionCount++;
  }

  dispose(): void {
    this.importsByFile.clear();
    this.manifestsByRoots.clear();
  }

  // The manifest of the roots when their sources were analyzed and have not changed since.
  analyzedManifestForRoots(rootPaths: string[]): ManifestPackage | undefined {
    return this.analysisOf(rootPaths.map(normalize)).manifest;
  }

  createManifestForRoots(rootPaths: string[]): ManifestPackage | undefined {
    const roots = rootPaths.map(normalize);
    const { closure, files, manifest: analyzed } = this.analysisOf(roots);
    if (closure.length === 0) {
      this.debug(`none of ${rootPaths.join(', ')} could be read`);
      return undefined;
    }
    if (analyzed) {
      return analyzed;
    }
    // Without a tsconfig the generator scans this directory, and the program follows imports from there.
    const tsConfigPath = this.configFileName ?? join(commonDirectory(roots), 'tsconfig.json');
    const manifest = this.generator.generate(tsConfigPath, closure);
    this.manifestsByRoots.set(roots.join('\n'), { files, manifest });
    return manifest;
  }

  private analysisOf(roots: string[]) {
    const closure = this.importClosure(roots);
    const files = closure.map((fileName) => this.importsByFile.get(fileName));
    const cached = this.manifestsByRoots.get(roots.join('\n'));
    const current =
      cached !== undefined &&
      cached.files.length === files.length &&
      cached.files.every((file, index) => file === files[index]);
    return { closure, files, manifest: current ? cached.manifest : undefined };
  }

  private importClosure(roots: string[]): string[] {
    const closure = new Set<string>();
    const queue = [...roots];
    while (queue.length > 0) {
      const fileName = queue.pop()!;
      if (closure.has(fileName) || isInNodeModules(fileName)) {
        continue;
      }
      const imports = this.importsOf(fileName);
      if (!imports) {
        continue;
      }
      closure.add(fileName);
      queue.push(...imports);
    }
    return [...closure];
  }

  private importsOf(fileName: string): string[] | undefined {
    const { sys } = this.typescript;
    const mtime = sys.getModifiedTime?.(fileName)?.valueOf();
    const cached = this.importsByFile.get(fileName);
    if (cached && cached.mtime === mtime) {
      return cached.imports;
    }
    const text = sys.readFile(fileName);
    if (text === undefined) {
      this.importsByFile.delete(fileName);
      return undefined;
    }
    const { options } = this.getCommandLine();
    const imports = this.typescript
      .preProcessFile(text, true, true)
      .importedFiles.flatMap(
        ({ fileName: specifier }) =>
          this.typescript.resolveModuleName(specifier, fileName, options, sys).resolvedModule
            ?.resolvedFileName ?? []
      )
      .map(normalize);
    this.importsByFile.set(fileName, { mtime, imports });
    return imports;
  }

  private debug(message: string): void {
    logger.debug(
      `[web-components-cem] ${message}${this.configFileName ? ` (${this.configFileName})` : ''}`
    );
  }
}

function commonDirectory(fileNames: string[]): string {
  const [first, ...rest] = fileNames.map((fileName) => dirname(fileName).split('/'));
  let length = first.length;
  for (const segments of rest) {
    const mismatch = first
      .slice(0, length)
      .findIndex((segment, index) => segment !== segments[index]);
    if (mismatch !== -1) {
      length = mismatch;
    }
  }
  return first.slice(0, length).join('/') || '/';
}
