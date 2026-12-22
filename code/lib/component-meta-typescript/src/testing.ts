import { createRequire } from 'node:module';

import { dirname } from 'pathe';
import ts from 'typescript';

import {
  type LoadedDocgenTypeScript,
  loadNativeTypeScriptModules,
} from './load-docgen-typescript.ts';
import type { NativeTypeScriptModules } from './native/native-typescript.ts';

export const DOCGEN_TS_API: LoadedDocgenTypeScript['api'] =
  process.env.STORYBOOK_DOCGEN_TS_API === 'native' ? 'native' : 'compiler';

export const TEST_NATIVE_TYPESCRIPT_PACKAGE =
  process.env.STORYBOOK_DOCGEN_TS_PACKAGE === 'tsrs' ? 'tsrs' : 'typescript-native';

export const TEST_NATIVE_TYPESCRIPT_DIR = dirname(
  createRequire(import.meta.url).resolve(`${TEST_NATIVE_TYPESCRIPT_PACKAGE}/package.json`)
);

export const loadTestNativeTypeScriptModules = (): Promise<NativeTypeScriptModules> =>
  loadNativeTypeScriptModules(
    (subpath) => import(`${TEST_NATIVE_TYPESCRIPT_PACKAGE}${subpath.slice(1)}`),
    TEST_NATIVE_TYPESCRIPT_DIR
  );

export async function loadTestTypeScript(
  api: LoadedDocgenTypeScript['api'] = DOCGEN_TS_API
): Promise<LoadedDocgenTypeScript> {
  return api === 'native'
    ? { api, typescript: await loadTestNativeTypeScriptModules() }
    : { api, typescript: ts };
}
