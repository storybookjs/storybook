import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';

import {
  frameworkPackages,
  rendererPackages,
  temporaryDirectory,
  versions,
} from 'storybook/internal/common';
import type { JsPackageManager } from 'storybook/internal/common';
import type { SupportedFramework } from 'storybook/internal/types';
import { type SupportedRenderer } from 'storybook/internal/types';

import getNpmTarballUrlDefault from 'get-npm-tarball-url';
import { unpackTar } from 'modern-tar/fs';
import invariant from 'tiny-invariant';

import { resolvePackageDir } from '../shared/utils/module.ts';

const resolveUsingBranchInstall = async (
  packageManager: JsPackageManager,
  request: string,
  requestedVersion: string | undefined
) => {
  const tempDirectory = await temporaryDirectory();
  const name = request as keyof typeof versions;

  // A community package has no entry in `versions`; callers pass the version init installs
  const version =
    requestedVersion || versions[name] || (await packageManager.latestVersion(request));

  // an artifact of esbuild + type=commonjs + exportmap
  // @ts-expect-error (default export)
  const getNpmTarballUrl = getNpmTarballUrlDefault.default || getNpmTarballUrlDefault;

  const url = getNpmTarballUrl(request, version, {
    registry: await packageManager.getRegistryURL(),
  });

  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download tarball from ${url}`);
  }

  // this unzips the tarball into the temp directory
  await pipeline(
    Readable.fromWeb(response.body as ReadableStream<Uint8Array>),
    createGunzip(),
    unpackTar(tempDirectory)
  );

  return join(tempDirectory, 'package');
};

/** Returns the package whose `template/cli` folder holds the example stories for a renderer. */
export function getTemplatePackageName(
  renderer: SupportedFramework | SupportedRenderer
): string | undefined {
  const [packageName] =
    Object.entries({ ...frameworkPackages, ...rendererPackages }).find(
      ([, value]) => value === renderer
    ) ?? [];
  return packageName;
}

export async function getRendererDir(
  packageManager: JsPackageManager,
  renderer: SupportedFramework | SupportedRenderer,
  version: string | undefined
) {
  const externalFramework = getTemplatePackageName(renderer);

  if (!externalFramework) {
    return null;
  }

  const packageJsonPath = join(externalFramework, 'package.json');

  const errors: Error[] = [];

  try {
    // The parent has to be a file inside the project for its `node_modules` to be searched
    return resolvePackageDir(
      externalFramework,
      pathToFileURL(join(process.cwd(), 'package.json')).href
    );
  } catch (e) {
    invariant(e instanceof Error);
    errors.push(e);
  }

  try {
    return await resolveUsingBranchInstall(packageManager, externalFramework, version);
  } catch (e) {
    invariant(e instanceof Error);
    errors.push(e);
  }

  throw new Error(`Cannot find ${packageJsonPath}, ${errors.map((e) => e.stack).join('\n\n')}`);
}
