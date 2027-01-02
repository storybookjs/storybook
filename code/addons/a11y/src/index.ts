import { definePreviewAddon } from 'storybook/internal/csf';

import { type A11yEngine, assertA11yEngine } from './engine.ts';
import * as addonAnnotations from './preview.tsx';
import type { A11yTypes } from './types.ts';

export { PARAM_KEY } from './constants.ts';
export * from './params.ts';
export { defineA11yEngine } from './engine.ts';
export type {
  A11yEngine,
  A11yEngineDefinition,
  A11yEngineInput,
  A11yEngineNodeResult,
  A11yEngineResults,
  A11yEngineRuleResult,
} from './engine.ts';
export { axeEngine, createAxeEngine } from './engines/axe.ts';
export type { AxeCoreApi, AxeEngineOptions } from './engines/axe.ts';
export type { A11yGlobals, A11yTypes, A11yReport } from './types.ts';

export interface A11yAddonOptions {
  /**
   * The engine for every story. `parameters.a11y.engine` overrides it. Defaults to axe-core.
   */
  engine?: A11yEngine;
}

export default ({ engine }: A11yAddonOptions = {}) => {
  if (engine === undefined) {
    return definePreviewAddon<A11yTypes>(addonAnnotations);
  }
  assertA11yEngine(engine, 'The `engine` option of addon-a11y');
  return definePreviewAddon<A11yTypes>({
    ...addonAnnotations,
    parameters: {
      ...addonAnnotations.parameters,
      a11y: { ...addonAnnotations.parameters.a11y, engine },
    },
  });
};
