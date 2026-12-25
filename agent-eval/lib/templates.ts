import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import type { Sandbox } from '@vercel/agent-eval';

import { isRecord } from './utils/type.ts';

type FixturePackageJson = {
  evals?: {
    template?: unknown;
    checkoutRegistry?: unknown;
    privateStorybook?: unknown;
  };
};

// A published package of this monorepo. `dependencies` lists the monorepo packages npm installs
// along with it.
export type WorkspacePackage = {
  name: string;
  dir: string;
  project: string;
  dependencies: string[];
};
export type StorybookWorkspace = Map<string, WorkspacePackage>;

export type EvalAgent = 'claude-code' | 'codex';
// 'none' = bare sandbox: no Storybook tooling flavor recorded in the agent
// context. Used by control cases that must provide zero agent support.
export type EvalIntegration = 'mcp' | 'plugin' | 'none';
type TemplateMetadata = {
  amazonLinuxPackages?: unknown;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AGENT_EVAL_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(AGENT_EVAL_ROOT, '..');
const TEMPLATES_DIR = path.join(AGENT_EVAL_ROOT, 'templates');
const EVALS_DIR = path.join(AGENT_EVAL_ROOT, 'evals');
const TEMPLATE_METADATA_FILE = 'eval-template.json';
const START_STORYBOOK_SCRIPT_SOURCE_PATH = path.join(
  AGENT_EVAL_ROOT,
  'lib',
  'mcp',
  'start-storybook-mcp.mjs'
);
const START_STORYBOOK_SCRIPT_SANDBOX_PATH = path.posix.join('scripts', 'start-storybook-mcp.mjs');
const TRANSCRIPT_HELPER_SOURCE_PATH = path.join(AGENT_EVAL_ROOT, 'lib', 'test-utils.ts');
const TRANSCRIPT_HELPER_SANDBOX_PATH = path.posix.join('__agent_eval__', 'test-utils.ts');
// The sandbox copy has to carry test-utils.ts's whole import graph, since these
// files are written verbatim and resolve relatively once there: test-utils.ts
// imports ./shell-parse.ts and ./utils/type.ts, and shell-parse.ts imports
// ./utils/type.ts too. Missing one fails every eval at import time, and only in
// the sandbox — so add the file here whenever that graph grows.
const SHELL_PARSE_SOURCE_PATH = path.join(AGENT_EVAL_ROOT, 'lib', 'shell-parse.ts');
const SHELL_PARSE_SANDBOX_PATH = path.posix.join('__agent_eval__', 'shell-parse.ts');
const TYPE_UTIL_SOURCE_PATH = path.join(AGENT_EVAL_ROOT, 'lib', 'utils', 'type.ts');
const TYPE_UTIL_SANDBOX_PATH = path.posix.join('__agent_eval__', 'utils', 'type.ts');
const AGENT_CONTEXT_SANDBOX_PATH = path.posix.join('__agent_eval__', 'agent.json');
const TEMPLATE_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const CHECKOUT_PACKAGES_DIR = 'local-packages';
// Read by start-storybook-mcp.mjs to fail the install when npm took one of these from the registry.
const CHECKOUT_PACKAGE_NAMES_SANDBOX_PATH = path.posix.join(CHECKOUT_PACKAGES_DIR, 'packages.json');
const WORKSPACE_SPEC = 'workspace:*';
const CHECKOUT_REGISTRY_PORT = 4873;
const CHECKOUT_REGISTRY_URL = `http://127.0.0.1:${CHECKOUT_REGISTRY_PORT}/`;
const CHECKOUT_REGISTRY_SERVER_SOURCE_PATH = path.join(
  AGENT_EVAL_ROOT,
  'lib',
  'checkout-registry-server.mjs'
);
// Outside the project, so the agent never sees the tarballs and the project copy stays small.
const CHECKOUT_REGISTRY_SANDBOX_DIR = '/tmp/agent-eval-registry';
const CHECKOUT_REGISTRY_UPLOAD_DIR = '.agent-eval-registry';
// Read by expectStorybookInstalledFromCheckout in an EVAL.ts.
const CHECKOUT_REGISTRY_INFO_SANDBOX_PATH = path.posix.join(
  '__agent_eval__',
  'checkout-registry.json'
);
// The CLIs `create storybook` and `storybook upgrade` run, the React + Vite framework, and the
// addons `create storybook` installs. `storybook upgrade` bumps every Storybook package a project
// has, so the registry also serves the MCP addon, which agents add when they upgrade through a
// published 10.x on the way to 11, and the Themes addon, which the setup skill adds (with
// `storybook add`, at the checkout's version) when the app switches themes. The registry also
// serves the monorepo packages these depend on.
const CHECKOUT_REGISTRY_PACKAGES = [
  'create-storybook',
  '@storybook/cli',
  'storybook',
  '@storybook/react-vite',
  '@storybook/addon-a11y',
  '@storybook/addon-docs',
  '@storybook/addon-mcp',
  '@storybook/addon-onboarding',
  '@storybook/addon-themes',
  '@storybook/addon-vitest',
  'eslint-plugin-storybook',
];
const execFileAsync = promisify(execFile);
const STORYBOOK_MAIN_PATTERN = /(^|\/)\.storybook\/main\.ts$/;
const STORYBOOK_MCP_ADDON = '@storybook/addon-mcp';
// Captures the entries of the `addons` list, without the trailing comma.
const STORYBOOK_ADDONS_PATTERN = /addons: \[([^\]]*?),?\s*\]/;
const STORYBOOK_MCP_SERVER_NAME = 'storybook-dev-mcp';
const STORYBOOK_MCP_URL = 'http://127.0.0.1:6006/mcp';
const CLAUDE_MCP_CONFIG_PATH = '.mcp.json';
const CODEX_CONFIG_PATH = '.codex/config.toml';
const CLAUDE_PLUGIN_SKILLS_DIR = path.join(REPO_ROOT, 'code', 'lib', 'claude-plugin', 'skills');
const CODEX_PLUGIN_SKILLS_DIR = path.join(
  REPO_ROOT,
  'code',
  'lib',
  'codex-plugin',
  'plugins',
  'storybook',
  'skills'
);

export async function setupSandbox(
  sandbox: Sandbox,
  options: { agent: EvalAgent; integration: EvalIntegration; model?: string }
): Promise<void> {
  await writeEvalSupportFiles(sandbox, options);

  const packageJson = await readFixturePackageJson(sandbox);
  const fixtureFiles = await readSandboxWorkspaceFiles(sandbox);
  const templateName = packageJson.evals?.template;

  if (templateName === undefined) {
    return;
  }

  if (typeof templateName !== 'string' || templateName.length === 0) {
    throw new Error('Expected package.json evals.template to be a non-empty string');
  }

  if (!TEMPLATE_NAME_PATTERN.test(templateName)) {
    throw new Error(
      'Expected package.json evals.template to contain only lowercase letters, numbers, and hyphens'
    );
  }

  const templateDir = path.join(TEMPLATES_DIR, templateName);
  const templateMetadata = await readTemplateMetadata(templateDir);
  let files = await readTemplateFiles(templateDir);

  if (Object.keys(files).length === 0) {
    throw new Error(`Template "${templateName}" does not contain any files`);
  }

  files = mergeTemplateAndFixtureFiles(files, fixtureFiles);

  if (options.integration === 'mcp') {
    addMcpAddon(files);
  }

  const workspace = await readStorybookWorkspace();
  let packedCheckout = false;
  if (process.env.EVAL_STORYBOOK_LATEST === '1') {
    await pointStorybookAtLatest(files, workspace);
  } else {
    const packages = await pointStorybookAtCheckout(files, workspace);
    if (packages.length > 0) {
      Object.assign(files, await packCheckoutPackages(packages));
      files[CHECKOUT_PACKAGE_NAMES_SANDBOX_PATH] = JSON.stringify(packages.map((pkg) => pkg.name));
      // Keeps the megabytes of tarballs out of the run's captured changes and saved results.
      ignoreInGit(files, `${CHECKOUT_PACKAGES_DIR}/`);
      packedCheckout = true;
    }
  }

  // The Storybook-starting postinstall script is maintained once in lib/mcp
  // and injected wherever a package.json references it, so the templates and
  // fixtures cannot drift apart.
  if (referencesStartStorybookScript(files)) {
    files[START_STORYBOOK_SCRIPT_SANDBOX_PATH] = await fs.readFile(
      START_STORYBOOK_SCRIPT_SOURCE_PATH,
      'utf8'
    );
    // The script's debug dumps land after the baseline commit and are not the agent's changes.
    ignoreInGit(files, 'mcp-debug/');
  }

  await setupTemplateSandbox(sandbox, templateMetadata);
  await sandbox.writeFiles(files);

  if (packedCheckout) {
    await decodeCheckoutPackages(sandbox);
  }

  if (packageJson.evals?.checkoutRegistry === true) {
    await startCheckoutRegistry(sandbox, workspace);
  }

  if (packageJson.evals?.privateStorybook === true) {
    await startPrivateStorybook(sandbox);
  }
}

const PRIVATE_STORYBOOK_URL = 'http://localhost:6100';
const PRIVATE_STORYBOOK_SERVER_SANDBOX_PATH = '/tmp/agent-eval-private-storybook.cjs';
const PRIVATE_STORYBOOK_LOG_SANDBOX_PATH = '/tmp/agent-eval-private-storybook.log';

// For evals whose fixture composes a private Storybook (`evals.privateStorybook` in the fixture,
// with PRIVATE_STORYBOOK_URL as the ref): every request gets the 401 with an OAuth challenge that
// a private Storybook on Chromatic answers a request without credentials with.
async function startPrivateStorybook(sandbox: Sandbox): Promise<void> {
  const challenge = `Bearer resource_metadata="${PRIVATE_STORYBOOK_URL}/.well-known/oauth-protected-resource"`;
  const server = `require('node:http')
  .createServer((_, res) => res.writeHead(401, { 'www-authenticate': ${JSON.stringify(challenge)} }).end())
  .listen(${new URL(PRIVATE_STORYBOOK_URL).port});`;
  const ping = `curl -s -o /dev/null -w '%{http_code}' ${PRIVATE_STORYBOOK_URL} | grep -q 401`;
  const result = await sandbox.runCommand('bash', [
    '-c',
    [
      `cat > ${PRIVATE_STORYBOOK_SERVER_SANDBOX_PATH} <<'JS'`,
      server,
      'JS',
      // Restarted in a loop, because agents stop a hung Storybook with `killall node`.
      `setsid bash -c 'while :; do node ${PRIVATE_STORYBOOK_SERVER_SANDBOX_PATH}; sleep 0.2; done' > ${PRIVATE_STORYBOOK_LOG_SANDBOX_PATH} 2>&1 < /dev/null &`,
      `for i in $(seq 1 100); do ${ping} && break; sleep 0.1; done`,
      `${ping} || { cat ${PRIVATE_STORYBOOK_LOG_SANDBOX_PATH}; exit 1; }`,
    ].join('\n'),
  ]);

  if (result.exitCode !== 0) {
    throw new Error(`Failed to start the private Storybook: ${result.stderr || result.stdout}`);
  }
}

function ignoreInGit(files: Record<string, string>, pattern: string): void {
  const gitignore = files['.gitignore'] ?? '';
  files['.gitignore'] =
    `${gitignore}${gitignore === '' || gitignore.endsWith('\n') ? '' : '\n'}${pattern}\n`;
}

// The harness commits the fixture before `setup` runs, so everything setup writes afterwards (the
// template, skills, MCP config) would show up as the agent's own change: in `git status`, in
// `storybook tools stories changed`, and in the files saved with the run. Call this last in `setup`.
export async function commitSandboxBaseline(sandbox: Sandbox): Promise<void> {
  const result = await sandbox.runCommand('bash', [
    '-c',
    'git add -A && git commit -q --allow-empty -m "Set up the project"',
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to commit the sandbox baseline: ${result.stderr || result.stdout}`);
  }
}

async function writeEvalSupportFiles(
  sandbox: Sandbox,
  options: { agent: EvalAgent; integration: EvalIntegration; model?: string }
): Promise<void> {
  await sandbox.writeFiles({
    [TRANSCRIPT_HELPER_SANDBOX_PATH]: await fs.readFile(TRANSCRIPT_HELPER_SOURCE_PATH, 'utf8'),
    [SHELL_PARSE_SANDBOX_PATH]: await fs.readFile(SHELL_PARSE_SOURCE_PATH, 'utf8'),
    [TYPE_UTIL_SANDBOX_PATH]: await fs.readFile(TYPE_UTIL_SOURCE_PATH, 'utf8'),
    [AGENT_CONTEXT_SANDBOX_PATH]: JSON.stringify(
      { agent: options.agent, model: options.model, integration: options.integration },
      null,
      2
    ).concat('\n'),
  });
}

async function readFixturePackageJson(sandbox: Sandbox): Promise<FixturePackageJson> {
  const content = await sandbox.readFile('package.json');
  const packageJson = JSON.parse(content) as unknown;

  if (!isRecord(packageJson)) {
    throw new Error('Fixture package.json must contain a JSON object');
  }

  return packageJson as FixturePackageJson;
}

async function readTemplateFiles(templateDir: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  await collectFiles({
    sourceDir: templateDir,
    targetDir: '',
    files,
    exclude: (filePath) => filePath === TEMPLATE_METADATA_FILE,
  });
  return files;
}

async function readTemplateMetadata(templateDir: string): Promise<TemplateMetadata> {
  const metadataPath = path.join(templateDir, TEMPLATE_METADATA_FILE);

  try {
    const metadata = JSON.parse(await fs.readFile(metadataPath, 'utf8')) as unknown;
    if (!isRecord(metadata)) {
      throw new Error(`${metadataPath} must contain a JSON object`);
    }
    return metadata;
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') {
      return {};
    }
    throw error;
  }
}

async function readSandboxWorkspaceFiles(sandbox: Sandbox): Promise<Record<string, string>> {
  const result = await sandbox.runCommand('bash', [
    '-lc',
    [
      'find . -type f',
      '  ! -path "./.git/*"',
      '  ! -path "./node_modules/*"',
      '  ! -path "./__agent_eval__/*"',
      '  ! -name "PROMPT.md"',
      '  ! -name "EVAL.ts"',
      '  ! -name "EVAL.tsx"',
      '  -print',
    ].join(' \\\n'),
  ]);

  if (result.exitCode !== 0) {
    throw new Error(`Failed to list fixture files in sandbox: ${result.stderr || result.stdout}`);
  }

  const files: Record<string, string> = {};
  for (const rawPath of result.stdout.split('\n')) {
    const filePath = rawPath.trim().replace(/^\.\//, '');
    if (filePath.length === 0) {
      continue;
    }
    files[filePath] = await sandbox.readFile(filePath);
  }

  return files;
}

function mergeTemplateAndFixtureFiles(
  templateFiles: Record<string, string>,
  fixtureFiles: Record<string, string>
): Record<string, string> {
  const files = { ...templateFiles };

  for (const [filePath, fixtureContent] of Object.entries(fixtureFiles)) {
    const templateContent = templateFiles[filePath];
    if (templateContent === undefined || !filePath.endsWith('.json')) {
      files[filePath] = fixtureContent;
      continue;
    }

    const merged = deepMergeJson(
      parseJsonFile(filePath, templateContent, 'template'),
      parseJsonFile(filePath, fixtureContent, 'fixture')
    );
    files[filePath] = JSON.stringify(merged, null, 2).concat('\n');
  }

  return files;
}

// Only the MCP experiments get the addon: the plugin skills have to work in a project without it.
export function addMcpAddon(files: Record<string, string>): void {
  for (const [filePath, content] of Object.entries(files)) {
    if (!STORYBOOK_MAIN_PATTERN.test(filePath)) {
      continue;
    }

    if (!STORYBOOK_ADDONS_PATTERN.test(content)) {
      throw new Error(`Cannot add ${STORYBOOK_MCP_ADDON}: ${filePath} has no "addons: [...]" list`);
    }
    files[filePath] = content.replace(
      STORYBOOK_ADDONS_PATTERN,
      (_, addons: string) =>
        `addons: [${[addons.trim(), `'${STORYBOOK_MCP_ADDON}'`].filter(Boolean).join(', ')}]`
    );

    const manifestPath = path.posix.join(path.posix.dirname(filePath), '..', 'package.json');
    const packageJson = parseJsonFile(manifestPath, files[manifestPath] ?? '', 'fixture');
    if (!isRecord(packageJson)) {
      throw new Error(`Expected ${manifestPath} to contain a JSON object`);
    }
    packageJson.devDependencies = {
      ...(isRecord(packageJson.devDependencies) ? packageJson.devDependencies : {}),
      [STORYBOOK_MCP_ADDON]: WORKSPACE_SPEC,
    };
    files[manifestPath] = JSON.stringify(packageJson, null, 2).concat('\n');
  }
}

function parseJsonFile(filePath: string, content: string, source: 'fixture' | 'template'): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch (error) {
    throw new Error(
      `Failed to parse ${source} JSON file ${filePath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

function deepMergeJson(templateValue: unknown, fixtureValue: unknown): unknown {
  if (!isRecord(templateValue) || !isRecord(fixtureValue)) {
    return fixtureValue;
  }

  const result: Record<string, unknown> = { ...templateValue };
  for (const [key, value] of Object.entries(fixtureValue)) {
    result[key] = key in result ? deepMergeJson(result[key], value) : value;
  }

  return result;
}

// The system libraries Playwright's chromium needs on the Amazon Linux
// sandbox image. Shared by every template that runs story tests, referenced
// from eval-template.json as `"amazonLinuxPackages": "playwright-chromium"`.
const PLAYWRIGHT_CHROMIUM_AMAZON_LINUX_PACKAGES = [
  'alsa-lib',
  'at-spi2-atk',
  'at-spi2-core',
  'atk',
  'cairo',
  'cups-libs',
  'dbus-libs',
  'libX11',
  'libXcomposite',
  'libXdamage',
  'libXext',
  'libXfixes',
  'libXrandr',
  'libxcb',
  'libxkbcommon',
  'mesa-libgbm',
  'nspr',
  'nss',
  'pango',
];

async function setupTemplateSandbox(
  sandbox: Sandbox,
  templateMetadata: TemplateMetadata
): Promise<void> {
  const amazonLinuxPackages =
    templateMetadata.amazonLinuxPackages === 'playwright-chromium'
      ? PLAYWRIGHT_CHROMIUM_AMAZON_LINUX_PACKAGES
      : templateMetadata.amazonLinuxPackages;
  if (amazonLinuxPackages === undefined) {
    return;
  }

  if (
    !Array.isArray(amazonLinuxPackages) ||
    !amazonLinuxPackages.every(
      (packageName) => typeof packageName === 'string' && /^[a-zA-Z0-9_.+-]+$/.test(packageName)
    )
  ) {
    throw new Error(
      `${TEMPLATE_METADATA_FILE} amazonLinuxPackages must be an array of package-name strings or the "playwright-chromium" preset`
    );
  }

  await installAmazonLinuxPackages(sandbox, amazonLinuxPackages);
}

async function installAmazonLinuxPackages(sandbox: Sandbox, packageNames: string[]): Promise<void> {
  if (packageNames.length === 0) {
    return;
  }

  const packageList = packageNames.join(' ');
  const result = await sandbox.runCommand('bash', [
    '-lc',
    [
      'set -e',
      'if grep -q \'ID="amzn"\' /etc/os-release && command -v dnf >/dev/null; then',
      '  if command -v sudo >/dev/null; then',
      `    sudo dnf install -y ${packageList}`,
      '  else',
      `    dnf install -y ${packageList}`,
      '  fi',
      'fi',
    ].join('\n'),
  ]);

  if (result.exitCode !== 0) {
    throw new Error(
      `Failed to install template system dependencies: ${result.stderr || result.stdout}`
    );
  }
}

// Point every `workspace:*` dependency in the sandbox manifests at a `pnpm pack` tarball of this
// checkout, and force the packed packages onto their tarballs through the root `overrides`,
// including the ones only reached through another monorepo package. Returns the packages to pack.
export async function pointStorybookAtCheckout(
  files: Record<string, string>,
  workspace: StorybookWorkspace
): Promise<WorkspacePackage[]> {
  // npm resolves a `file:` override relative to the workspace package whose dependency it
  // replaces, so these keep only their own spec.
  const directInWorkspacePackage = new Set<string>();
  const direct = await replaceWorkspaceSpecs(files, workspace, (pkg, manifestDir) => {
    if (manifestDir !== '.') {
      directInWorkspacePackage.add(pkg.name);
    }
    return checkoutPackageSpec(manifestDir, pkg.name);
  });

  const packages = new Map(direct.map((pkg) => [pkg.name, pkg]));
  for (const pkg of packages.values()) {
    for (const name of pkg.dependencies) {
      const dependency = workspace.get(name);
      if (dependency) {
        packages.set(name, dependency);
      }
    }
  }

  const overridden = [...packages.keys()].filter((name) => !directInWorkspacePackage.has(name));
  if (overridden.length > 0) {
    const rootPackageJson = parseJsonFile('package.json', files['package.json'] ?? '', 'fixture');
    if (!isRecord(rootPackageJson)) {
      throw new Error('Expected the sandbox package.json to contain a JSON object');
    }
    rootPackageJson.overrides = {
      ...(isRecord(rootPackageJson.overrides) ? rootPackageJson.overrides : {}),
      ...Object.fromEntries(overridden.map((name) => [name, checkoutPackageSpec('.', name)])),
    };
    files['package.json'] = JSON.stringify(rootPackageJson, null, 2).concat('\n');
  }

  return [...packages.values()];
}

async function pointStorybookAtLatest(
  files: Record<string, string>,
  workspace: StorybookWorkspace
): Promise<void> {
  await replaceWorkspaceSpecs(files, workspace, (pkg) => resolveDistTagVersion(pkg.name, 'latest'));
}

// Rewrites each `workspace:*` dependency in the sandbox root and workspace manifests with
// `resolve`, and returns the monorepo packages it rewrote.
async function replaceWorkspaceSpecs(
  files: Record<string, string>,
  workspace: StorybookWorkspace,
  resolve: (pkg: WorkspacePackage, manifestDir: string) => string | Promise<string>
): Promise<WorkspacePackage[]> {
  const replaced: WorkspacePackage[] = [];

  for (const filePath of workspacePackageJsonPaths(files)) {
    const packageJson = parseJsonFile(filePath, files[filePath] ?? '', 'fixture');
    if (!isRecord(packageJson)) {
      continue;
    }

    let changed = false;
    for (const field of ['dependencies', 'devDependencies'] as const) {
      const dependencies = packageJson[field];
      if (!isRecord(dependencies)) {
        continue;
      }

      for (const [name, spec] of Object.entries(dependencies)) {
        if (typeof spec !== 'string' || !spec.startsWith('workspace:')) {
          continue;
        }
        if (spec !== WORKSPACE_SPEC) {
          throw new Error(`${filePath} depends on ${name}@${spec}; use ${WORKSPACE_SPEC}`);
        }
        const pkg = workspace.get(name);
        if (!pkg) {
          throw new Error(
            `${filePath} depends on ${name}@${WORKSPACE_SPEC}, but ${name} is not a published package of this monorepo`
          );
        }
        dependencies[name] = await resolve(pkg, path.posix.dirname(filePath));
        replaced.push(pkg);
        changed = true;
      }
    }

    // Leave files without Storybook deps byte-identical to their source, so
    // sandbox snapshots don't pick up reformatting noise.
    if (changed) {
      files[filePath] = JSON.stringify(packageJson, null, 2).concat('\n');
    }
  }

  return replaced;
}

function checkoutPackageSpec(manifestDir: string, packageName: string): string {
  return `file:${path.posix.relative(manifestDir, checkoutTarballPath(packageName))}`;
}

function checkoutTarballPath(packageName: string): string {
  return path.posix.join(
    CHECKOUT_PACKAGES_DIR,
    `${packageName.replace(/^@/, '').replace('/', '-')}.tgz`
  );
}

let storybookWorkspace: Promise<StorybookWorkspace> | undefined;

export function readStorybookWorkspace(): Promise<StorybookWorkspace> {
  storybookWorkspace ??= (async () => {
    const { stdout } = await execPnpm(['m', 'ls', '--json', '--depth', '-1'], { cwd: REPO_ROOT });
    const workspacePackages = JSON.parse(stdout) as { path: string }[];
    const manifests = await Promise.all(
      workspacePackages.map(async (workspacePackage) => {
        const location = path.relative(REPO_ROOT, workspacePackage.path).split(path.sep).join('/');
        const manifest = JSON.parse(
          await fs.readFile(path.join(REPO_ROOT, location, 'package.json'), 'utf8')
        ) as {
          name: string;
          private?: boolean;
          dependencies?: Record<string, string>;
          peerDependencies?: Record<string, string>;
          peerDependenciesMeta?: Record<string, { optional?: boolean }>;
        };
        return { location, manifest };
      })
    );
    const published = manifests.filter(({ manifest }) => !manifest.private);
    const names = new Set(published.map(({ manifest }) => manifest.name));

    const packages = await Promise.all(
      published.map(async ({ location, manifest }): Promise<WorkspacePackage> => {
        const project = JSON.parse(
          await fs.readFile(path.join(REPO_ROOT, location, 'project.json'), 'utf8')
        ) as { name: string };
        return {
          name: manifest.name,
          dir: location,
          project: project.name,
          dependencies: [
            ...Object.keys(manifest.dependencies ?? {}),
            // npm installs required peers too, so one left out here would come from the registry.
            ...Object.keys(manifest.peerDependencies ?? {}).filter(
              (name) => !manifest.peerDependenciesMeta?.[name]?.optional
            ),
          ].filter((name) => names.has(name)),
        };
      })
    );
    return new Map(packages.map((pkg) => [pkg.name, pkg]));
  })();
  return storybookWorkspace;
}

type PackState = { tarballs: Map<string, string>; queue: Promise<unknown> };

const PACK_STATE = Symbol.for('storybook.agent-eval.pack-state');

// One per process, not per module: agent-eval loads each experiment with its own module cache, so
// the experiments of one run each get their own copy of this module.
export function sharedPackState(): PackState {
  const store = globalThis as typeof globalThis & { [PACK_STATE]?: PackState };
  store[PACK_STATE] ??= { tarballs: new Map(), queue: Promise.resolve() };
  return store[PACK_STATE];
}

// Compiles and packs each package once per process. Sandbox setups run concurrently, so the runs
// are chained: a compile for one sandbox must not rewrite a `dist` another one is still packing.
async function packCheckoutPackages(packages: WorkspacePackage[]): Promise<Record<string, string>> {
  const state = sharedPackState();
  if (packages.every((pkg) => state.tarballs.has(pkg.name))) {
    return readPackedTarballs(packages);
  }

  const run = state.queue.then(async () => {
    const unpacked = packages.filter((pkg) => !state.tarballs.has(pkg.name));
    if (unpacked.length > 0) {
      await compileCheckoutPackages(unpacked);
    }
    await Promise.all(
      unpacked.map(async (pkg) => state.tarballs.set(pkg.name, await packCheckoutPackage(pkg)))
    );
    return readPackedTarballs(packages);
  });
  state.queue = run.catch(() => undefined);
  return run;
}

function readPackedTarballs(packages: WorkspacePackage[]): Record<string, string> {
  const names = new Set(packages.map((pkg) => pkg.name));
  return Object.fromEntries(
    [...sharedPackState().tarballs]
      .filter(([name]) => names.has(name))
      .map(([name, tarball]) => [`${checkoutTarballPath(name)}.base64`, tarball])
  );
}

// Every monorepo package a template or fixture installs from the checkout, so CI can compile them
// before the evals start: sandbox setup runs inside each eval's timeout.
export async function readTemplateCheckoutPackages(): Promise<WorkspacePackage[]> {
  const workspace = await readStorybookWorkspace();
  const packages = new Map<string, WorkspacePackage>();
  // No manifest lists the addon: setup adds it for the MCP experiments.
  const mcpAddon = workspace.get(STORYBOOK_MCP_ADDON);
  if (mcpAddon) {
    packages.set(mcpAddon.name, mcpAddon);
  }
  for (const sourceDir of [TEMPLATES_DIR, EVALS_DIR]) {
    for await (const manifestPath of fs.glob('**/package.json', {
      cwd: sourceDir,
      exclude: (name) => name === 'node_modules',
    })) {
      const content = await fs.readFile(path.join(sourceDir, manifestPath), 'utf8');
      const manifestPackages = await pointStorybookAtCheckout(
        { 'package.json': content },
        workspace
      );
      const evals = (JSON.parse(content) as FixturePackageJson).evals;
      if (evals?.checkoutRegistry === true) {
        manifestPackages.push(...checkoutRegistryPackages(workspace));
      }
      for (const pkg of manifestPackages) {
        packages.set(pkg.name, pkg);
      }
    }
  }
  return [...packages.values()];
}

export function checkoutRegistryPackages(workspace: StorybookWorkspace): WorkspacePackage[] {
  const packages = new Map<string, WorkspacePackage>();
  const add = (name: string) => {
    const pkg = workspace.get(name);
    if (!pkg) {
      throw new Error(`${name} is not a published package of this monorepo`);
    }
    if (!packages.has(name)) {
      packages.set(name, pkg);
      pkg.dependencies.forEach(add);
    }
  };
  CHECKOUT_REGISTRY_PACKAGES.forEach(add);
  return [...packages.values()];
}

// For evals whose agent installs Storybook itself (`evals.checkoutRegistry` in the fixture), so
// `npm create storybook@next` and `npx storybook@next upgrade` install this checkout instead of the
// published prerelease. The registry publishes the checkout under `next`, keeps `latest` on the
// published release until that release is on the checkout's major, and sends every other request
// on to npm.
async function startCheckoutRegistry(
  sandbox: Sandbox,
  workspace: StorybookWorkspace
): Promise<void> {
  const packages = checkoutRegistryPackages(workspace);
  const tarballs = await packCheckoutPackages(packages);
  // Every published package of the monorepo carries the version of code/package.json.
  const { version } = JSON.parse(
    await fs.readFile(path.join(REPO_ROOT, 'code', 'package.json'), 'utf8')
  ) as { version: string };

  await sandbox.writeFiles({
    ...Object.fromEntries(
      Object.entries(tarballs).map(([tarballPath, tarball]) => [
        path.posix.join(CHECKOUT_REGISTRY_UPLOAD_DIR, path.posix.basename(tarballPath)),
        tarball,
      ])
    ),
    [path.posix.join(CHECKOUT_REGISTRY_UPLOAD_DIR, 'registry.json')]: JSON.stringify({
      version,
      tarballs: Object.fromEntries(
        packages.map((pkg) => [pkg.name, path.posix.basename(checkoutTarballPath(pkg.name))])
      ),
      workspacePackages: [...workspace.keys()],
    }),
    [path.posix.join(CHECKOUT_REGISTRY_UPLOAD_DIR, 'server.mjs')]: await fs.readFile(
      CHECKOUT_REGISTRY_SERVER_SOURCE_PATH,
      'utf8'
    ),
    [CHECKOUT_REGISTRY_INFO_SANDBOX_PATH]: JSON.stringify({ url: CHECKOUT_REGISTRY_URL, version }),
  });

  const ping = `curl -sf ${CHECKOUT_REGISTRY_URL}-/ping > /dev/null`;
  const result = await sandbox.runCommand('bash', [
    '-c',
    [
      'set -e',
      `rm -rf ${CHECKOUT_REGISTRY_SANDBOX_DIR} && mkdir -p ${CHECKOUT_REGISTRY_SANDBOX_DIR}`,
      `cd ${CHECKOUT_REGISTRY_UPLOAD_DIR}`,
      `for f in *.base64; do base64 -d "$f" > "${CHECKOUT_REGISTRY_SANDBOX_DIR}/\${f%.base64}"; done`,
      `mv registry.json server.mjs ${CHECKOUT_REGISTRY_SANDBOX_DIR}/`,
      `cd .. && rm -rf ${CHECKOUT_REGISTRY_UPLOAD_DIR}`,
      // Restarted in a loop, because agents stop a hung Storybook with `killall node`.
      `setsid bash -c 'while :; do node ${CHECKOUT_REGISTRY_SANDBOX_DIR}/server.mjs ${CHECKOUT_REGISTRY_SANDBOX_DIR} ${CHECKOUT_REGISTRY_PORT}; sleep 0.2; done' > ${CHECKOUT_REGISTRY_SANDBOX_DIR}/server.log 2>&1 < /dev/null &`,
      `for i in $(seq 1 100); do ${ping} && break; sleep 0.1; done`,
      `${ping} || { cat ${CHECKOUT_REGISTRY_SANDBOX_DIR}/server.log; exit 1; }`,
      // User-level, so it applies wherever the agent runs npm and stays out of the project.
      `npm config set registry ${CHECKOUT_REGISTRY_URL} --location=user`,
    ].join('\n'),
  ]);

  if (result.exitCode !== 0) {
    throw new Error(`Failed to start the checkout registry: ${result.stderr || result.stdout}`);
  }
}

export async function compileCheckoutPackages(packages: WorkspacePackage[]): Promise<void> {
  const projects = packages.map((pkg) => pkg.project).join(',');
  try {
    // Only the production build emits the type declarations a published package ships.
    await execPnpm(
      ['exec', 'nx', 'run-many', '-t', 'compile', '-c', 'production', '--projects', projects],
      {
        cwd: REPO_ROOT,
        maxBuffer: 64 * 1024 * 1024,
      }
    );
  } catch (error) {
    const output = isRecord(error) ? `${error.stdout ?? ''}${error.stderr ?? ''}` : '';
    throw new Error(
      `Failed to compile ${projects}:\n${output.trimEnd().split('\n').slice(-40).join('\n')}`,
      {
        cause: error,
      }
    );
  }
}

// `pnpm pack` applies the package's `files` list and rewrites its `workspace:` ranges, exactly
// like a publish. The sandbox only takes text files and core ships binary assets, so the tarball
// travels base64-encoded.
async function packCheckoutPackage(pkg: WorkspacePackage): Promise<string> {
  const packDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-eval-packages-'));
  try {
    const tarballPath = path.join(packDir, path.posix.basename(checkoutTarballPath(pkg.name)));
    await execPnpm(['pack', '--out', tarballPath], {
      cwd: path.join(REPO_ROOT, pkg.dir),
    });
    return (await fs.readFile(tarballPath)).toString('base64');
  } finally {
    await fs.rm(packDir, { recursive: true, force: true });
  }
}

// Windows only finds `pnpm.cmd` through a shell, which then needs paths with spaces quoted.
function execPnpm(args: string[], options: { cwd: string; maxBuffer?: number }) {
  const isWindows = process.platform === 'win32';
  return execFileAsync(
    'pnpm',
    isWindows ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args,
    { ...options, shell: isWindows }
  );
}

async function decodeCheckoutPackages(sandbox: Sandbox): Promise<void> {
  const result = await sandbox.runCommand('bash', [
    '-c',
    `set -e; cd ${CHECKOUT_PACKAGES_DIR}; for f in *.base64; do base64 -d "$f" > "\${f%.base64}"; rm "$f"; done`,
  ]);

  if (result.exitCode !== 0) {
    throw new Error(`Failed to decode the checkout packages: ${result.stderr || result.stdout}`);
  }
}

function referencesStartStorybookScript(files: Record<string, string>): boolean {
  return workspacePackageJsonPaths(files).some((filePath) =>
    (files[filePath] ?? '').includes('start-storybook-mcp.mjs')
  );
}

// The sandbox root package.json plus workspace packages.
function workspacePackageJsonPaths(files: Record<string, string>): string[] {
  return Object.keys(files).filter(
    (filePath) =>
      (filePath === 'package.json' || filePath.endsWith('/package.json')) &&
      !filePath.includes('node_modules/')
  );
}

const distTagVersionCache = new Map<string, string>();

async function resolveDistTagVersion(packageName: string, distTag: string): Promise<string> {
  const cacheKey = `${packageName}@${distTag}`;
  const cached = distTagVersionCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const response = await fetch(
    `https://registry.npmjs.org/-/package/${encodeURIComponent(packageName)}/dist-tags`
  );
  if (!response.ok) {
    throw new Error(
      `Failed to resolve dist-tags for ${packageName}: ${response.status} ${response.statusText}`
    );
  }

  const distTags = (await response.json()) as unknown;
  const version = isRecord(distTags) ? distTags[distTag] : undefined;
  if (typeof version !== 'string') {
    throw new Error(`Package ${packageName} has no "${distTag}" dist-tag`);
  }

  distTagVersionCache.set(cacheKey, version);
  return version;
}

async function collectFiles(options: {
  sourceDir: string;
  targetDir: string;
  files: Record<string, string>;
  relativeDir?: string;
  exclude?: (filePath: string) => boolean;
}): Promise<void> {
  const relativeDir = options.relativeDir ?? '';
  const dir = path.join(options.sourceDir, relativeDir);
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const sourceRelativePath = relativeDir ? path.join(relativeDir, entry.name) : entry.name;
    const sandboxRelativePath = toPosixPath(sourceRelativePath);
    if (options.exclude?.(sandboxRelativePath)) {
      continue;
    }

    const fullPath = path.join(options.sourceDir, sourceRelativePath);

    if (entry.isDirectory()) {
      await collectFiles({ ...options, relativeDir: sourceRelativePath });
      continue;
    }

    if (entry.isFile()) {
      options.files[toSandboxPath(options.targetDir, sandboxRelativePath)] = await fs.readFile(
        fullPath,
        'utf8'
      );
    }
  }
}

/**
 * Register the Storybook MCP in whichever config format the agent reads. `url`
 * defaults to the sandbox-local Storybook; pass an absolute URL to point the
 * agent at an externally hosted build instead.
 */
export async function writeStorybookMcpConfig(
  sandbox: Sandbox,
  agent: EvalAgent,
  url: string = STORYBOOK_MCP_URL
): Promise<void> {
  await registerMcpServer(sandbox, agent, STORYBOOK_MCP_SERVER_NAME, { url });
}

export async function writeClaudeMcpConfig(sandbox: Sandbox): Promise<void> {
  await writeStorybookMcpConfig(sandbox, 'claude-code');
}

export async function writeCodexMcpConfig(sandbox: Sandbox): Promise<void> {
  await writeStorybookMcpConfig(sandbox, 'codex');
}

// The section a project that uses the Storybook MCP server adds to its agent instructions: the
// server instructions, which run the skills with `--mcp`. Codex in code mode (the default for GPT-6
// models) shows MCP server instructions only once the model searches its tools, so AGENTS.md is
// what reaches it. Storybook does not write this section yet; the docs will ask MCP users to add
// it (SB-2127: https://linear.app/chromaui/issue/SB-2127).
export async function writeMcpAgentInstructions(sandbox: Sandbox): Promise<void> {
  // The stable server from npm serves other instructions and has no `skills --mcp`.
  if (process.env.EVAL_STORYBOOK_LATEST === '1') {
    return;
  }
  // Imported by path, not statically: agent-eval's tsc would otherwise type-check core's sources.
  const { buildServerInstructions } = (await import(
    path.join(
      AGENT_EVAL_ROOT,
      '..',
      'code/core/src/cli/skills/content/build-workflow-instructions.ts'
    )
  )) as {
    buildServerInstructions: (options: { testSupported: boolean; docsEnabled: boolean }) => string;
  };
  await writeStorybookAgentInstructions(
    sandbox,
    `${buildServerInstructions({ testSupported: true, docsEnabled: true })}\n`
  );
}

export const LUNA_INSTRUCTIONS_SCRIPT_PATH = path.join(__dirname, 'codex-luna-instructions.cjs');
export const LUNA_TEST_RULE =
  '- Do not add or run tests unless the user asks you to test or verify implementation.';
export const SOL_TEST_RULES = '^- (Do not write tests for reversible|Run tests appropriate)';

// Luna's own rule makes it skip `test-run` on most UI tasks. With Sol's rules, the Luna experiments
// stand in for Sol in CI at a fraction of the cost.
export async function writeCodexLunaTestRules(sandbox: Sandbox, model: string): Promise<void> {
  // The harness installs the same CLI after `setup`; installing it here first lets the script
  // read the catalog of the binary that runs. Retried once, as the harness retries its install.
  const install = await sandbox.runCommand('bash', [
    '-c',
    'npm install -g @openai/codex || npm install -g @openai/codex',
  ]);
  if (install.exitCode !== 0) {
    throw new Error(`Failed to install the Codex CLI: ${install.stderr || install.stdout}`);
  }

  const slug = model.split('?', 1)[0] ?? model;
  const result = await sandbox.runCommand('node', [
    '-e',
    await fs.readFile(LUNA_INSTRUCTIONS_SCRIPT_PATH, 'utf8'),
    slug,
    LUNA_TEST_RULE,
    SOL_TEST_RULES,
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to write the ${slug} instructions: ${result.stderr || result.stdout}`);
  }

  // A top-level key, so it goes before the `[tables]` the other steps append.
  let existing = '';
  try {
    existing = await sandbox.readFile(CODEX_CONFIG_PATH);
  } catch {
    // No config yet.
  }
  const rest = existing.replace(/^model_instructions_file = .*\n+/, '');
  await sandbox.writeFiles({
    [CODEX_CONFIG_PATH]: `model_instructions_file = ${JSON.stringify(result.stdout.trim())}\n\n${rest}`,
  });
  await trustCodexProject(sandbox);
}

// Codex reads a project's `.codex/config.toml` only when the user trusts the project, so without
// this it starts without the MCP server and the instructions that the config names. The harness
// copies a Vercel sandbox to `/workspace` before the agent runs, so that path is trusted too.
async function trustCodexProject(sandbox: Sandbox): Promise<void> {
  const result = await sandbox.runCommand('bash', [
    '-c',
    [
      'mkdir -p ~/.codex',
      'for project in "$(pwd -P)" /workspace; do',
      '  grep -qsF "[projects.\\"$project\\"]" ~/.codex/config.toml && continue',
      '  printf \'[projects."%s"]\\ntrust_level = "trusted"\\n\\n\' "$project" >> ~/.codex/config.toml',
      'done',
    ].join('\n'),
  ]);
  if (result.exitCode !== 0) {
    throw new Error(`Failed to trust the project in Codex: ${result.stderr || result.stdout}`);
  }
}

async function appendCodexConfig(sandbox: Sandbox, section: string): Promise<void> {
  let existing = '';
  try {
    existing = await sandbox.readFile(CODEX_CONFIG_PATH);
  } catch {
    // No config yet.
  }

  if (existing.includes(section.split('\n', 1)[0] ?? section)) {
    return;
  }

  const config = existing.length > 0 ? `${existing.trimEnd()}\n\n${section}` : section;
  await sandbox.writeFiles({
    [CODEX_CONFIG_PATH]: config,
  });
  await trustCodexProject(sandbox);
}

// The section that `create storybook` and `storybook upgrade` add next to the skills, which makes
// agents use them. Call it after every other step that writes AGENTS.md or CLAUDE.md, as a user's
// own files exist before Storybook adds the section. `section` replaces the skills section.
export async function writeStorybookAgentInstructions(
  sandbox: Sandbox,
  section?: string
): Promise<void> {
  // Imported by path, not statically: agent-eval's tsc would otherwise type-check core's sources.
  const { planStorybookAgentInstructions } = (await import(
    path.join(AGENT_EVAL_ROOT, '..', 'code/core/src/cli/agentInstructions.ts')
  )) as {
    planStorybookAgentInstructions: (
      read: (file: string) => Promise<string | undefined>,
      mode: 'install',
      section?: string
    ) => Promise<Record<string, string>>;
  };
  await sandbox.writeFiles(
    await planStorybookAgentInstructions(
      async (file) => {
        // `test` exits with 1 for a missing file. Anything else is a failed check, not a missing file.
        const { exitCode, stderr } = await sandbox.runCommand('test', ['-f', file]);
        if (exitCode > 1) {
          throw new Error(`Failed to check for ${file}: ${stderr}`);
        }
        return exitCode === 0 ? sandbox.readFile(file) : undefined;
      },
      'install',
      section
    )
  );
}

export async function writeClaudePluginSkills(sandbox: Sandbox): Promise<void> {
  await writePluginSkills(sandbox, CLAUDE_PLUGIN_SKILLS_DIR, path.posix.join('.claude', 'skills'));
}

export async function writeCodexPluginSkills(sandbox: Sandbox): Promise<void> {
  await writePluginSkills(sandbox, CODEX_PLUGIN_SKILLS_DIR, path.posix.join('.agents', 'skills'));
}

/** A remote (`url`) or local stdio (`command`/`args`) MCP server. */
export type McpServerSpec = { url: string } | { command: string; args?: string[] };

const MCP_SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Register an arbitrary MCP server in whichever config format the agent
 * reads. Unlike writeStorybookMcpConfig this makes no assumption about what
 * the server is — callers pick the name the agent will see.
 */
export async function registerMcpServer(
  sandbox: Sandbox,
  agent: EvalAgent,
  serverName: string,
  spec: McpServerSpec
): Promise<void> {
  // The name lands unquoted in a TOML section header for Codex.
  if (!MCP_SERVER_NAME_PATTERN.test(serverName)) {
    throw new Error(`registerMcpServer: server name must match ${String(MCP_SERVER_NAME_PATTERN)}`);
  }

  if (agent === 'claude-code') {
    await writeClaudeMcpServer(
      sandbox,
      serverName,
      'url' in spec
        ? { type: 'http', url: spec.url }
        : { command: spec.command, args: spec.args ?? [] }
    );
    return;
  }

  const body =
    'url' in spec
      ? `url = ${JSON.stringify(spec.url)}\ndefault_tools_approval_mode = "auto"\nstartup_timeout_sec = 30\ntool_timeout_sec = 120`
      : `command = ${JSON.stringify(spec.command)}\nargs = [${(spec.args ?? [])
          .map((arg) => JSON.stringify(arg))
          .join(', ')}]\ndefault_tools_approval_mode = "auto"`;
  await appendCodexConfig(sandbox, `[mcp_servers.${serverName}]\n${body}\n`);
}

/**
 * Copy one skill directory into the agent's skills root, keeping the
 * directory's own name as the skill name. Relative paths resolve against
 * agent-eval/.
 */
export async function installSkillDir(
  sandbox: Sandbox,
  agent: EvalAgent,
  sourceDir: string
): Promise<void> {
  const skillsRoot =
    agent === 'claude-code'
      ? path.posix.join('.claude', 'skills')
      : path.posix.join('.agents', 'skills');
  const resolvedDir = path.resolve(AGENT_EVAL_ROOT, sourceDir);
  await writePluginSkills(
    sandbox,
    resolvedDir,
    path.posix.join(skillsRoot, path.basename(resolvedDir))
  );
}

async function writePluginSkills(
  sandbox: Sandbox,
  sourceDir: string,
  targetDir: string
): Promise<void> {
  const files: Record<string, string> = {};
  await collectFiles({ sourceDir, targetDir, files });
  await sandbox.writeFiles(files);
}

async function writeClaudeMcpServer(
  sandbox: Sandbox,
  serverName: string,
  serverConfig: Record<string, unknown>
): Promise<void> {
  const config = await readClaudeMcpConfig(sandbox);
  const mcpServers = isRecord(config.mcpServers) ? config.mcpServers : {};

  await sandbox.writeFiles({
    [CLAUDE_MCP_CONFIG_PATH]: JSON.stringify(
      {
        ...config,
        mcpServers: {
          ...mcpServers,
          [serverName]: serverConfig,
        },
      },
      null,
      2
    ).concat('\n'),
  });
}

async function readClaudeMcpConfig(sandbox: Sandbox): Promise<Record<string, unknown>> {
  let rawConfig: string;
  try {
    rawConfig = await sandbox.readFile(CLAUDE_MCP_CONFIG_PATH);
  } catch {
    return {};
  }

  const config = JSON.parse(rawConfig) as unknown;
  if (!isRecord(config)) {
    throw new Error(`${CLAUDE_MCP_CONFIG_PATH} must contain a JSON object`);
  }
  return config;
}

function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join(path.posix.sep);
}

function toSandboxPath(targetDir: string, filePath: string): string {
  return targetDir.length > 0 ? path.posix.join(toPosixPath(targetDir), filePath) : filePath;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}
