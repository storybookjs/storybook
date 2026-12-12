/** Whether Node runs with `--preserve-symlinks`, from the CLI, `NODE_OPTIONS` or the env var. */
export function isPreservingSymlinks() {
  const { NODE_OPTIONS = '', NODE_PRESERVE_SYMLINKS } = process.env;
  return (
    NODE_PRESERVE_SYMLINKS === '1' ||
    NODE_OPTIONS.split(/\s+/).includes('--preserve-symlinks') ||
    process.execArgv.includes('--preserve-symlinks')
  );
}
