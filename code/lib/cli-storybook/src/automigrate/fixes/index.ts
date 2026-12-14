import { csfFactories } from '../../codemod/csf-factories.ts';
import type { CommandFix, Fix } from '../types.ts';
import { angularToAngularVite } from './angular-to-angular-vite.ts';
import { angularViteRemoveCompodoc } from './angular-vite-remove-compodoc.ts';
import { webComponentsRuntimeManifest } from './web-components-runtime-manifest.ts';
import { csfNextMockedArgs } from './csf-next-mocked-args.ts';
import { addonSvelteCsfToCore } from './addon-svelte-csf-to-core.ts';
import { argtypesDefaultValue } from './argtypes-default-value.ts';
import { globaltypesDefaultValue } from './globaltypes-default-value.ts';
import { componentSubtitle } from './component-subtitle.ts';
import { eslintPlugin } from './eslint-plugin.ts';
import { docgenServer } from './docgen-server.ts';
import { nextjsToNextjsVite } from './nextjs-to-nextjs-vite.ts';
import { reactViteToTanstackReact } from './react-vite-to-tanstack-react.ts';
import { removeChangeDetectionFlag } from './remove-change-detection-flag.ts';
import { removeLegacyFeatureFlags } from './remove-legacy-feature-flags.ts';
import { removeExperimentalReview } from './remove-experimental-review.ts';
import { rnOndeviceAddonsToDeviceAddons } from './rn-ondevice-addons-to-device-addons.ts';
import { rnRemoveBuiltInOndeviceAddons } from './rn-remove-built-in-ondevice-addons.ts';
import { storybookPackageNameConflict } from './storybook-package-name-conflict.ts';
import { storySortToMain } from './story-sort-to-main.ts';
import { setConfigLayout } from './set-config-layout.ts';
import { sidebarFilters } from './sidebar-filters.ts';
import { sveltekitMockingBeforeEach } from './sveltekit-mocking-before-each.ts';
import { skills } from './skills.ts';
import { tagFilterApi } from './tag-filter-api.ts';
import {
  typescriptCompilerApi,
  typescriptDependency,
  typescriptNativeApi,
} from './typescript-dependency.ts';
import { typescript7ReactDocgen } from './typescript-7-react-docgen.ts';
import { upgradeStorybookRelatedDependencies } from './upgrade-storybook-related-dependencies.ts';
import { viewportDefaultViewport } from './viewport-default-viewport.ts';
import { vitestSetupFile } from './vitest-setup-file.ts';
import { wrapGetAbsolutePath } from './wrap-getAbsolutePath.ts';

export * from '../types.ts';

export const allFixes: Fix[] = [
  eslintPlugin,
  upgradeStorybookRelatedDependencies,
  vitestSetupFile,
  componentSubtitle,
  argtypesDefaultValue,
  globaltypesDefaultValue,
  // After `globaltypesDefaultValue`: a viewport default it moves to `initialGlobals` keeps winning.
  viewportDefaultViewport,
  rnOndeviceAddonsToDeviceAddons,
  rnRemoveBuiltInOndeviceAddons,
  nextjsToNextjsVite,
  angularToAngularVite,
  angularViteRemoveCompodoc,
  webComponentsRuntimeManifest,
  reactViteToTanstackReact,
  addonSvelteCsfToCore,
  sveltekitMockingBeforeEach,
  wrapGetAbsolutePath,
  storybookPackageNameConflict,
  storySortToMain,
  setConfigLayout,
  tagFilterApi,
  sidebarFilters,
  csfNextMockedArgs,
  removeExperimentalReview,
  removeChangeDetectionFlag,
  removeLegacyFeatureFlags,
  skills,
  docgenServer,
  typescriptDependency,
  typescriptNativeApi,
  typescriptCompilerApi,
  // TEMPORARY(ts-7.1): see `typescript-7-react-docgen.ts`.
  typescript7ReactDocgen,
];

export const commandFixes: CommandFix[] = [csfFactories];
