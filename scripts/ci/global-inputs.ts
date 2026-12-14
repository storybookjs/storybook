const GLOBAL_INPUTS = [
  /(^|\/)(package\.json|yarn\.lock|\.yarnrc[^/]*|nx\.json|\.nvmrc|tsconfig[^/]*\.json|vite(st)?((\.[\w-]+)*\.(config|workspace|shared|setup)|-setup)\.[^/]*)$/,
  /^(\.yarn\/patches|code\/__mocks__)\//,
];

const WORKSPACE_MANIFEST =
  /^(code\/(addons|builders|frameworks|lib|presets|renderers)\/[^/]+)\/package\.json$/;

/**
 * Return the directory of the workspace package whose manifest `file` is. `code/core` is left out:
 * every other package imports it, so its manifest stays a global input.
 */
export const getWorkspaceManifestDir = (file: string) => WORKSPACE_MANIFEST.exec(file)?.[1];

/** A change to a global input can affect any test, so it needs the full suite. */
export const isGlobalInput = (file: string) =>
  !getWorkspaceManifestDir(file) && GLOBAL_INPUTS.some((pattern) => pattern.test(file));

/** Tests read fixtures and snapshots from disk, so `vitest related` cannot trace them to a test. */
export const isTestFixture = (file: string) => /(^|\/)(__[^/]+__|fixtures)\//.test(file);
