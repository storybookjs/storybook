/**
 * Decides whether a changed file affects a test specification.
 *
 * The watcher reports native paths (backslashes on Windows), while module ids and
 * dependency sets can be posix-flavored (e.g. preview annotations resolved via
 * `pathe`), so both sides are compared in posix space, with the native path kept
 * as a fallback for dependency sets that hold native entries.
 */
export const isAffectedByChange = (
  changedFilePath: string,
  moduleId: string,
  dependencies: Set<string>
): boolean => {
  const toPosix = (p: string) => (p.startsWith('\\?\\') ? p : p.replace(/\\/g, '/'));
  const changed = toPosix(changedFilePath);
  return (
    changed === toPosix(moduleId) || dependencies.has(changed) || dependencies.has(changedFilePath)
  );
};
