import { isCI } from 'storybook/internal/common';

export interface RunEnvironment {
  /** True when this run must not write to the project. */
  ci: boolean;
  ciProvider?: string;
  agent?: string;
}

/**
 * CI providers and the variable that each one sets, in the order and with the names of `std-env`
 * 4.3, which later Storybook versions use. `ci: false` marks a host that is no CI.
 */
const PROVIDERS: [name: string, variable?: string, options?: { ci: boolean }][] = [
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
  ['EDGEONE_PAGES', 'EO_PAGES_CI', { ci: true }],
];

/** AI coding agents and the variables that each one sets, as `std-env` 4.3 detects them. */
const AGENTS: [name: string, detect: (env: NodeJS.ProcessEnv) => boolean][] = [
  ['claude', (env) => !!(env.CLAUDECODE || env.CLAUDE_CODE)],
  ['replit', (env) => !!env.REPL_ID],
  ['gemini', (env) => !!env.GEMINI_CLI],
  ['codex', (env) => !!(env.CODEX_SANDBOX || env.CODEX_THREAD_ID)],
  ['opencode', (env) => !!env.OPENCODE],
  ['pi', (env) => /\.pi[\\/]agent/.test(env.PATH ?? '')],
  ['auggie', (env) => !!env.AUGMENT_AGENT],
  ['goose', (env) => !!env.GOOSE_PROVIDER],
  ['junie', (env) => !!(env.JUNIE_DATA || env.JUNIE_SHIM_PATH)],
  ['copilot', (env) => !!(env.COPILOT_AGENT || env.COPILOT_CLI)],
  ['devin', (env) => /devin/.test(env.EDITOR ?? '')],
  ['cursor', (env) => !!env.CURSOR_AGENT],
  ['kiro', (env) => !process.stdout?.isTTY && /kiro/.test(env.TERM_PROGRAM ?? '')],
];

/** The CI provider of this run, or undefined. A host that is no CI, such as StackBlitz, is none. */
export function detectCIProvider(env = process.env): string | undefined {
  for (const [name, variable, options] of PROVIDERS) {
    if (env[variable ?? name]) {
      return options?.ci === false ? undefined : name.toLowerCase();
    }
  }
  return undefined;
}

/** The AI coding agent that runs this process, or undefined. `AI_AGENT` names it explicitly. */
export function detectAgentName(env = process.env): string | undefined {
  if (env.AI_AGENT) {
    const name = env.AI_AGENT.toLowerCase();
    return name === 'github_copilot_vscode_agent' || name === 'github_copilot_cloud_agent'
      ? 'copilot'
      : name;
  }
  return AGENTS.find(([, detect]) => detect(env))?.[0];
}

/**
 * Tell a CI run from a local one. A detected CI provider is always CI. The `CI` variable alone is
 * CI only when no agent runs: agents set it on local machines and in sandboxes to make commands
 * end.
 */
export function detectRunEnvironment(): RunEnvironment {
  const ciProvider = detectCIProvider();
  const agent = detectAgentName();
  return {
    ci: ciProvider !== undefined || (isCI() === true && agent === undefined),
    ...(ciProvider && { ciProvider }),
    ...(agent && { agent }),
  };
}
