// Storybook 8.6 does not depend on `std-env`. These tables are copied from std-env 4.0.0, the
// version that Storybook 10.6 uses, so all lines report the same provider and agent names.

type EnvCheck = string | ((env: NodeJS.ProcessEnv) => boolean);

const matches =
  (name: string, pattern: RegExp): EnvCheck =>
  (env) =>
    !!env[name] && pattern.test(env[name] as string);

// The first entry with a set variable wins.
const AGENTS: [name: string, checks: EnvCheck[]][] = [
  ['claude', ['CLAUDECODE', 'CLAUDE_CODE']],
  ['replit', ['REPL_ID']],
  ['gemini', ['GEMINI_CLI']],
  ['codex', ['CODEX_SANDBOX', 'CODEX_THREAD_ID']],
  ['opencode', ['OPENCODE']],
  ['pi', [matches('PATH', /\.pi[\\/]agent/)]],
  ['auggie', ['AUGMENT_AGENT']],
  ['goose', ['GOOSE_PROVIDER']],
  ['devin', [matches('EDITOR', /devin/)]],
  ['cursor', ['CURSOR_AGENT']],
  ['kiro', [matches('TERM_PROGRAM', /kiro/)]],
];

// [name, variable (defaults to the name), { ci }]. `ci: false` marks a host that is no CI.
const PROVIDERS: [name: string, variable?: string, info?: { ci: boolean }][] = [
  ['APPVEYOR'],
  ['AWS_AMPLIFY', 'AWS_APP_ID', { ci: true }],
  ['AZURE_PIPELINES', 'SYSTEM_TEAMFOUNDATIONCOLLECTIONURI'],
  ['AZURE_STATIC', 'INPUT_AZURE_STATIC_WEB_APPS_API_TOKEN'],
  ['APPCIRCLE', 'AC_APPCIRCLE'],
  ['BAMBOO', 'bamboo_planKey'],
  ['BITBUCKET', 'BITBUCKET_COMMIT'],
  ['BITRISE', 'BITRISE_IO'],
  ['BUDDY', 'BUDDY_WORKSPACE_ID'],
  ['BUILDKITE'],
  ['CIRCLE', 'CIRCLECI'],
  ['CIRRUS', 'CIRRUS_CI'],
  ['CLOUDFLARE_PAGES', 'CF_PAGES', { ci: true }],
  ['CLOUDFLARE_WORKERS', 'WORKERS_CI', { ci: true }],
  ['GOOGLE_CLOUDRUN', 'K_SERVICE'],
  ['GOOGLE_CLOUDRUN_JOB', 'CLOUD_RUN_JOB'],
  ['CODEBUILD', 'CODEBUILD_BUILD_ARN'],
  ['CODEFRESH', 'CF_BUILD_ID'],
  ['DRONE'],
  ['DRONE', 'DRONE_BUILD_EVENT'],
  ['DSARI'],
  ['GITHUB_ACTIONS'],
  ['GITLAB', 'GITLAB_CI'],
  ['GITLAB', 'CI_MERGE_REQUEST_ID'],
  ['GOCD', 'GO_PIPELINE_LABEL'],
  ['LAYERCI'],
  ['JENKINS', 'JENKINS_URL'],
  ['HUDSON', 'HUDSON_URL'],
  ['MAGNUM'],
  ['NETLIFY'],
  ['NETLIFY', 'NETLIFY_LOCAL', { ci: false }],
  ['NEVERCODE'],
  ['RENDER'],
  ['SAIL', 'SAILCI'],
  ['SEMAPHORE'],
  ['SCREWDRIVER'],
  ['SHIPPABLE'],
  ['SOLANO', 'TDDIUM'],
  ['STRIDER'],
  ['TEAMCITY', 'TEAMCITY_VERSION'],
  ['TRAVIS'],
  ['VERCEL', 'NOW_BUILDER'],
  ['VERCEL', 'VERCEL', { ci: false }],
  ['VERCEL', 'VERCEL_ENV', { ci: false }],
  ['APPCENTER', 'APPCENTER_BUILD_ID'],
  ['CODESANDBOX', 'CODESANDBOX_SSE', { ci: false }],
  ['CODESANDBOX', 'CODESANDBOX_HOST', { ci: false }],
  ['STACKBLITZ'],
  ['STORMKIT'],
  ['CLEAVR'],
  ['ZEABUR'],
  ['CODESPHERE', 'CODESPHERE_APP_ID', { ci: true }],
  ['RAILWAY', 'RAILWAY_PROJECT_ID'],
  ['RAILWAY', 'RAILWAY_SERVICE_ID'],
  ['DENO-DEPLOY', 'DENO_DEPLOY'],
  ['DENO-DEPLOY', 'DENO_DEPLOYMENT_ID'],
  ['FIREBASE_APP_HOSTING', 'FIREBASE_APP_HOSTING', { ci: true }],
];

/** The AI agent that runs this process, as std-env's `detectAgent` names it. */
export function detectAgentName(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.AI_AGENT) {
    return env.AI_AGENT.toLowerCase();
  }
  const found = AGENTS.find(([, checks]) =>
    checks.some((check) => (typeof check === 'string' ? !!env[check] : check(env)))
  );
  return found?.[0];
}

/** The CI provider or host that runs this process, as std-env's `detectProvider` names it. */
export function detectProvider(env: NodeJS.ProcessEnv = process.env): {
  name: string;
  ci?: boolean;
} {
  for (const [name, variable, info] of PROVIDERS) {
    if (env[variable ?? name]) {
      return { name: name.toLowerCase(), ...info };
    }
  }
  if (env.SHELL === '/bin/jsh' && (process.versions as Record<string, string>)?.webcontainer) {
    return { name: 'stackblitz', ci: false };
  }
  return { name: '', ci: false };
}

export interface RunEnvironment {
  /** True when this run must not write to the project. */
  ci: boolean;
  ciProvider?: string;
  agent?: string;
}

/**
 * Tell a CI run from a local one. A detected CI provider is always CI. The `CI` variable alone is
 * CI only when no agent runs: agents set it on local machines and in sandboxes to make commands
 * end.
 */
export function detectRunEnvironment(): RunEnvironment {
  const provider = detectProvider();
  // The table also has hosts that are no CI, such as CodeSandbox and StackBlitz.
  const ciProvider = provider.name && provider.ci !== false ? provider.name : undefined;
  const agent = detectAgentName();
  return {
    ci: ciProvider !== undefined || (Boolean(process.env.CI) && agent === undefined),
    ...(ciProvider && { ciProvider }),
    ...(agent && { agent }),
  };
}
