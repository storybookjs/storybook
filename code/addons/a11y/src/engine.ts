import type { AxeResults, ContextSpec, NodeResult, Result, RunOptions, Spec } from 'axe-core';

const ENGINE_BRAND = Symbol.for('storybook/a11y/engine');

/** What the addon hands to an engine for one check. */
export interface A11yEngineInput {
  storyId: string;
  /** What to check, in axe-core's context format, without Storybook's own elements. */
  context: ContextSpec;
  /** `parameters.a11y.config`, as the user wrote it. */
  config: Spec;
  /** `parameters.a11y.options`, as the user wrote it. */
  options: RunOptions;
}

export type A11yEngineNodeResult = Pick<NodeResult, 'target'> & Partial<Omit<NodeResult, 'target'>>;

/** One rule's results. The addon fills in the fields an engine leaves out. */
export type A11yEngineRuleResult = Pick<Result, 'id'> &
  Partial<Omit<Result, 'id' | 'nodes'>> & {
    nodes?: A11yEngineNodeResult[];
  };

/** What an engine returns. The addon fills in the fields an engine leaves out. */
export type A11yEngineResults = Partial<Omit<AxeResults, ResultGroup>> & {
  violations: A11yEngineRuleResult[];
  incomplete: A11yEngineRuleResult[];
  passes: A11yEngineRuleResult[];
  inapplicable?: A11yEngineRuleResult[];
};

type ResultGroup = 'violations' | 'incomplete' | 'passes' | 'inapplicable';

const RESULT_GROUPS = ['violations', 'incomplete', 'passes', 'inapplicable'] as const;

export interface A11yEngineDefinition {
  /** Results carry it as `testEngine.name`, unless `run` returns its own `testEngine`. */
  name: string;
  version?: string;
  /** Resolves to results in axe-core's shape. The addon never runs two checks at once. */
  run: (input: A11yEngineInput) => Promise<A11yEngineResults>;
}

/**
 * Define an accessibility engine for `parameters.a11y.engine` or the addon's `engine` option.
 *
 * Load the checker library inside `run`, so that the preview loads it only when a check runs.
 */
export function defineA11yEngine(definition: A11yEngineDefinition): A11yEngine {
  if (!definition?.name || typeof definition.run !== 'function') {
    throw new TypeError('An a11y engine needs a `name` and a `run` function.');
  }
  return Object.freeze(new A11yEngine(definition));
}

/** A class instance, so that `combineParameters` replaces an engine instead of merging two. */
class A11yEngine implements Readonly<A11yEngineDefinition> {
  readonly name: string;

  readonly version?: string;

  readonly run: A11yEngineDefinition['run'];

  constructor({ name, version, run }: A11yEngineDefinition) {
    this.name = name;
    this.version = version;
    this.run = run;
  }

  [ENGINE_BRAND]() {
    return true as const;
  }

  toJSON() {
    return { name: this.name, version: this.version };
  }
}

export type { A11yEngine };

const isA11yEngine = (value: unknown): value is A11yEngine =>
  typeof value === 'object' &&
  value !== null &&
  ENGINE_BRAND in value &&
  Object.hasOwn(value, 'name') &&
  Object.hasOwn(value, 'run');

export function assertA11yEngine(value: unknown, source: string): asserts value is A11yEngine {
  if (!isA11yEngine(value)) {
    throw new TypeError(
      `${source} must be created with \`defineA11yEngine\` from \`@storybook/addon-a11y\`.`
    );
  }
}

export function normalizeEngineResults(results: unknown, engine: A11yEngine): AxeResults {
  if (typeof results !== 'object' || results === null) {
    throw new TypeError(`The a11y engine "${engine.name}" returned no results.`);
  }

  const raw = results as Partial<Record<ResultGroup, unknown>> & Partial<AxeResults>;

  for (const group of ['violations', 'incomplete', 'passes'] as const) {
    if (!Array.isArray(raw[group])) {
      throw new TypeError(
        `The a11y engine "${engine.name}" returned no \`${group}\` array. Engines must return results in axe-core's shape.`
      );
    }
  }

  const groups = Object.fromEntries(
    RESULT_GROUPS.map((group) => [
      group,
      ((raw[group] as A11yEngineRuleResult[] | undefined) ?? []).map((result) =>
        normalizeRuleResult(result, group)
      ),
    ])
  ) as Pick<AxeResults, ResultGroup>;

  return {
    ...raw,
    toolOptions: raw.toolOptions ?? {},
    timestamp: raw.timestamp ?? new Date().toISOString(),
    url: raw.url ?? document.location.href,
    testRunner: raw.testRunner ?? { name: engine.name },
    testEnvironment: raw.testEnvironment ?? {
      userAgent: '',
      windowWidth: globalThis.innerWidth,
      windowHeight: globalThis.innerHeight,
    },
    testEngine: raw.testEngine?.name
      ? raw.testEngine
      : { name: engine.name, version: engine.version ?? '' },
    ...groups,
  };
}

function normalizeRuleResult(result: A11yEngineRuleResult, group: ResultGroup): Result {
  const help = result.help || result.description || result.id;
  return {
    ...result,
    impact: result.impact ?? null,
    tags: result.tags ?? [],
    help,
    description: result.description || help,
    helpUrl: result.helpUrl ?? '',
    nodes: nodesOrWholeDocument(result.nodes ?? [], group).map((node) =>
      normalizeNodeResult(node, group, help)
    ),
  };
}

const nodesOrWholeDocument = (nodes: A11yEngineNodeResult[], group: ResultGroup) =>
  nodes.length === 0 && (group === 'violations' || group === 'incomplete')
    ? [{ target: ['html'] }]
    : nodes;

function normalizeNodeResult(
  node: A11yEngineNodeResult,
  group: ResultGroup,
  help: string
): NodeResult {
  const any = node.any ?? [];
  const all = node.all ?? [];
  const none = node.none ?? [];
  const failureSummary =
    group === 'violations' || group === 'incomplete'
      ? (node.failureSummary ??
        ([...any, ...all, ...none].map((check) => check.message).join('\n') || help))
      : node.failureSummary;
  return {
    ...node,
    html: node.html === undefined ? (node.target ?? []).flat().join(' ') : node.html,
    impact: node.impact ?? null,
    any,
    all,
    none,
    ...(failureSummary === undefined ? {} : { failureSummary }),
  };
}
