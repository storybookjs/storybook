import { dirname, resolve } from 'pathe';
import type ts from 'typescript';

/**
 * Declares or augments something outside its own module: `declare global`, `declare module`, a
 * namespace, or a UMD global (`export as namespace`).
 */
const AMBIENT_DECLARATION =
  /\bdeclare\s+(?:global|module)\b|\bnamespace\s+[\w.]+\s*\{|^\s*module\s+[\w.]+\s*\{|\bexport\s+as\s+namespace\b/m;
/** A triple-slash directive loads files that no import names, such as a lib or a types package. */
const TRIPLE_SLASH_REFERENCE = /\/\/\/\s*<reference\b/;
/** Only a file with an import or export at its top level is a module; other files are scripts. */
const TOP_LEVEL_IMPORT_OR_EXPORT = /^(?:import|export)\b/m;
const JS_FILE = /\.[cm]?jsx?$/;

const isAmbient = (text: string) =>
  AMBIENT_DECLARATION.test(text) ||
  TRIPLE_SLASH_REFERENCE.test(text) ||
  !TOP_LEVEL_IMPORT_OR_EXPORT.test(text);

interface Frame {
  fileName: string;
  /** Unvisited dependencies, last one first; absent until the file is read. */
  pending?: string[];
  ambient?: boolean;
}

/**
 * Finds the files of a tsconfig's program that can change the types of files that never import
 * them: global scripts, `declare global` and `declare module` augmentations, and files with
 * triple-slash references. A program rooted at these files plus the requested ones gives the
 * requested files the types the whole program gives them, without parsing everything else.
 *
 * It follows the imports of every root file without parsing them, the way the program loads them,
 * and lists the files in the program's load order, so that declarations merge in the same order. A
 * file it cannot classify counts as ambient, which only adds a file the whole program has too.
 *
 * Returns `undefined` for options under which this walk could load other files than the program.
 */
export function findAmbientFiles(
  typescript: typeof ts,
  { fileNames, options, projectReferences }: ts.ParsedCommandLine,
  currentDirectory: string
): string[] | undefined {
  const { ModuleResolutionKind } = typescript;
  if (
    options.noResolve ||
    options.maxNodeModuleJsDepth ||
    projectReferences?.length ||
    options.moduleResolution === ModuleResolutionKind.Node16 ||
    options.moduleResolution === ModuleResolutionKind.NodeNext
  ) {
    return undefined;
  }

  const host = typescript.sys;
  const moduleCache = typescript.createModuleResolutionCache(
    currentDirectory,
    (fileName) => fileName,
    options
  );
  const typeReferenceCache = typescript.createTypeReferenceDirectiveResolutionCache(
    currentDirectory,
    (fileName) => fileName,
    options,
    moduleCache.getPackageJsonInfoCache()
  );

  // The program loads a file's references, then its type references, then its imports.
  const getDependencies = (fileName: string, text: string): string[] => {
    const info = typescript.preProcessFile(text, true, JS_FILE.test(fileName));
    const dependencies = info.referencedFiles.map((reference) =>
      resolve(dirname(fileName), reference.fileName)
    );
    for (const directive of info.typeReferenceDirectives) {
      const resolved = typescript.resolveTypeReferenceDirective(
        directive.fileName,
        fileName,
        options,
        host,
        undefined,
        typeReferenceCache
      ).resolvedTypeReferenceDirective;
      if (resolved?.resolvedFileName) {
        dependencies.push(resolved.resolvedFileName);
      }
    }
    for (const imported of info.importedFiles) {
      const resolved = typescript.resolveModuleName(
        imported.fileName,
        fileName,
        options,
        host,
        moduleCache
      ).resolvedModule;
      // The program does not load JavaScript from packages, as `maxNodeModuleJsDepth` is 0.
      if (
        resolved &&
        !(resolved.isExternalLibraryImport && JS_FILE.test(resolved.resolvedFileName))
      ) {
        dependencies.push(resolved.resolvedFileName);
      }
    }
    return dependencies;
  };

  const seen = new Set<string>();
  const ambientFiles: string[] = [];
  // Depth first, and a file is listed after its dependencies, as the program orders its files.
  const stack: Frame[] = fileNames.map((fileName) => ({ fileName })).reverse();
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (!frame.pending) {
      const text =
        seen.has(frame.fileName) || frame.fileName.endsWith('.json')
          ? undefined
          : host.readFile(frame.fileName);
      seen.add(frame.fileName);
      if (text === undefined) {
        stack.pop();
        continue;
      }
      frame.pending = getDependencies(frame.fileName, text).reverse();
      frame.ambient = isAmbient(text);
    }
    const dependency = frame.pending.pop();
    if (dependency !== undefined) {
      stack.push({ fileName: dependency });
      continue;
    }
    stack.pop();
    if (frame.ambient) {
      ambientFiles.push(frame.fileName);
    }
  }
  return ambientFiles;
}
