import type * as AxeCore from 'axe-core';
import type { RunOptions, Spec } from 'axe-core';

import { type A11yEngine, defineA11yEngine } from '../engine.ts';

export type AxeCoreApi = Pick<typeof AxeCore, 'reset' | 'configure' | 'run' | 'version'>;

const RULES_NEEDING_PAGE_LANDMARKS = ['region'] as const;

const getDisabledRules = (rules: Spec['rules'] = []) => {
  const disabledRules: NonNullable<RunOptions['rules']> = {};

  for (const { id, enabled } of rules) {
    if (!id || typeof enabled !== 'boolean') {
      continue;
    }

    if (enabled) {
      delete disabledRules[id];
    } else {
      disabledRules[id] = { enabled: false };
    }
  }

  return disabledRules;
};

const mergeDisabledRulesIntoRunOptions = (options: RunOptions, config: Spec): RunOptions => {
  // axe.run({ runOnly }) can re-enable tagged rules, so mirror configured disables into
  // the same run options object without mutating the user's parameters.
  if (!options.runOnly) {
    return options;
  }

  const disabledRules = getDisabledRules(config.rules);

  if (Object.keys(disabledRules).length === 0) {
    return options;
  }

  return {
    ...options,
    rules: {
      ...disabledRules,
      ...options.rules,
    },
  };
};

const loadAxeCore = async (): Promise<AxeCoreApi> => {
  const axeCore = await import('axe-core');
  // When Vite can't optimize deps in pnpm projects, the UMD import resolves to nothing and axe
  // is only on the global.
  return axeCore?.default || (globalThis as any).axe;
};

const configureInLayers = (axe: AxeCoreApi, engineConfig: Spec = {}, storyConfig: Spec = {}) => {
  const storybookRules = RULES_NEEDING_PAGE_LANDMARKS.map((id) => ({ id, enabled: false }));
  axe.configure({ ...engineConfig, rules: [...storybookRules, ...(engineConfig.rules ?? [])] });
  axe.configure(storyConfig);
  return [...storybookRules, ...(engineConfig.rules ?? []), ...(storyConfig.rules ?? [])];
};

export interface AxeEngineOptions {
  /** Engine name in results, such as `axe-core-acme`. Defaults to `axe-core`. */
  name?: string;
  /** Load a custom axe-core build, such as a fork with extra rules. */
  load?: () => Promise<AxeCoreApi>;
  /** Configuration for every story. `parameters.a11y.config` applies after it. */
  config?: Spec;
}

/** Create an engine that runs axe-core, or a build of axe-core that you load. */
export function createAxeEngine({
  name = 'axe-core',
  load = loadAxeCore,
  config: baseConfig,
}: AxeEngineOptions = {}) {
  return defineA11yEngine({
    name,
    run: async ({ context, config, options }) => {
      const axe = await load();

      // reset() also removes rules and checks added by earlier configure() calls.
      axe.reset();

      const rules = configureInLayers(axe, baseConfig, config);

      const results = await axe.run(context, mergeDisabledRulesIntoRunOptions(options, { rules }));

      // The `no-passes` reporter leaves out every group except `violations`.
      return {
        ...results,
        incomplete: results.incomplete ?? [],
        passes: results.passes ?? [],
        testEngine: { ...results.testEngine, name },
      };
    },
  });
}

export const axeEngine: A11yEngine = createAxeEngine();
