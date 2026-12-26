import {
  RENDERERS_WITH_TYPESCRIPT_DOCGEN,
  readTypeScriptPackageForDocgen,
} from 'storybook/internal/common';
import { SupportedRenderer } from 'storybook/internal/types';

import { resolve } from 'pathe';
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
  if (configDir) {
    try {
      const { version } = readTypeScriptPackageForDocgen({
        specifier: specifier ?? 'typescript',
        configDir: resolve(configDir),
      });
      return specifier ? { version, specifier } : { version };
    } catch {
      if (specifier) {
        return undefined;
      }
      // Fall back to the package manager lookup when TypeScript cannot be resolved from configDir.
    }
  } else if (specifier) {
    return undefined;
  }

  const declaredVersion = await packageManager.getDeclaredVersionSpecifier('typescript');
  const coercedVersion = declaredVersion ? coerce(declaredVersion) : null;
  const version = coercedVersion ? normalize(coercedVersion) : null;
  return version ? { version } : undefined;
}
