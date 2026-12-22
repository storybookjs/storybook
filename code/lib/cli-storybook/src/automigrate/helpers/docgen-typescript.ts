import {
  RENDERERS_WITH_TYPESCRIPT_DOCGEN,
  readTypeScriptPackageForDocgen,
} from 'storybook/internal/common';
import { SupportedRenderer } from 'storybook/internal/types';

import { normalize, coerce } from 'verkit';

import type { CheckOptions } from '../types.ts';

export const RENDERERS_REQUIRING_TYPESCRIPT: readonly SupportedRenderer[] = [
  ...RENDERERS_WITH_TYPESCRIPT_DOCGEN,
  SupportedRenderer.ANGULAR,
];

export async function getDocgenTypeScriptVersion({
  mainConfig,
  configDir,
  packageManager,
}: Pick<CheckOptions, 'mainConfig' | 'configDir' | 'packageManager'>): Promise<
  { version: string; specifier?: string } | undefined
> {
  const specifier = (mainConfig.typescript as { docgenSpecifier?: string } | undefined)
    ?.docgenSpecifier;
  if (!specifier) {
    if (configDir) {
      try {
        return {
          version: readTypeScriptPackageForDocgen({ specifier: 'typescript', configDir }).version,
        };
      } catch {
        // Fall back to the package manager lookup when TypeScript cannot be resolved from configDir.
      }
    }
    const declaredVersion = await packageManager.getDeclaredVersionSpecifier('typescript');
    const coercedVersion = declaredVersion ? coerce(declaredVersion) : null;
    const version = coercedVersion ? normalize(coercedVersion) : null;
    return version ? { version } : undefined;
  }
  if (!configDir) {
    return undefined;
  }
  try {
    return { version: readTypeScriptPackageForDocgen({ specifier, configDir }).version, specifier };
  } catch {
    return undefined;
  }
}
