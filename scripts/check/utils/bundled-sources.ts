import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

import { dirname, isAbsolute, join, relative, resolve } from 'pathe';

const require = createRequire(import.meta.url);

const esbuildNamespace = /^[a-z][\w-]+:/i;

type Metafile = {
  inputs: Record<string, { imports?: { path: string; external?: boolean }[] }>;
};

export function getForeignBundledFiles(rootDir: string, packageDir: string, metafiles: Metafile[]) {
  const packagePath = relative(rootDir, packageDir);
  const bundledFiles = metafiles.flatMap(({ inputs }) =>
    Object.entries(inputs).flatMap(([input, { imports = [] }]) => {
      const inputPath = resolve(packageDir, input);
      const namespacedImports = imports
        .filter(({ path, external }) => !external && esbuildNamespace.test(path))
        .map(({ path }) => resolve(dirname(inputPath), path.replace(esbuildNamespace, '')));

      return esbuildNamespace.test(input) ? namespacedImports : [inputPath, ...namespacedImports];
    })
  );
  const foreignFiles = bundledFiles
    .map((file) => relative(rootDir, file))
    .filter(
      (file) =>
        !file.startsWith('../') &&
        !isAbsolute(file) &&
        !file.includes('node_modules/') &&
        !file.startsWith(`${packagePath}/`)
    );

  return [...new Set(foreignFiles)].sort();
}

function getIgnoredFiles(rootDir: string, files: string[]) {
  const { status, stdout } = spawnSync('git', ['check-ignore', '-z', '--stdin'], {
    cwd: rootDir,
    input: files.join('\0'),
    encoding: 'utf8',
  });
  if (status !== 0 && status !== 1) {
    throw new Error(`git check-ignore exited with ${status}`);
  }

  return new Set(stdout.split('\0').filter(Boolean));
}

function getCompileInputs(rootDir: string, project: string) {
  const stdoutDir = mkdtempSync(join(tmpdir(), 'nx-inputs-'));
  const stdoutPath = join(stdoutDir, 'stdout.json');
  const stdout = openSync(stdoutPath, 'w');

  try {
    const { status } = spawnSync(
      process.execPath,
      [require.resolve('nx/bin/nx.js'), 'show', 'target', 'inputs', `${project}:compile`, '--json'],
      { cwd: rootDir, stdio: ['ignore', stdout, 'inherit'] }
    );
    if (status !== 0) {
      throw new Error(`nx show target inputs ${project}:compile exited with ${status}`);
    }

    return new Set<string>(JSON.parse(readFileSync(stdoutPath, 'utf8')).files);
  } finally {
    closeSync(stdout);
    rmSync(stdoutDir, { recursive: true, force: true });
  }
}

export function getUndeclaredBundledSources(
  rootDir: string,
  packageDir: string,
  metafileDir: string
) {
  const metafiles = readdirSync(metafileDir).map((file): Metafile =>
    JSON.parse(readFileSync(join(metafileDir, file), 'utf8'))
  );
  const foreignFiles = getForeignBundledFiles(rootDir, packageDir, metafiles);
  if (foreignFiles.length === 0) {
    return [];
  }

  const ignoredFiles = getIgnoredFiles(rootDir, foreignFiles);
  const sourceFiles = foreignFiles.filter((file) => !ignoredFiles.has(file));
  if (sourceFiles.length === 0) {
    return [];
  }

  const { name } = JSON.parse(readFileSync(join(packageDir, 'project.json'), 'utf8'));
  const compileInputs = getCompileInputs(rootDir, name);

  return sourceFiles.filter((file) => !compileInputs.has(file));
}
