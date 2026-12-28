import { normalize } from 'pathe';

/**
 * Decides whether a changed file affects a test specification.
 *
 * The watcher reports native paths (backslashes, possibly a lowercase drive letter,
 * on Windows), while module ids and dependency sets can be posix-flavored (e.g.
 * preview annotations resolved via `pathe`, which also uppercases the drive
 * letter), so both sides are compared through the same pathe normalization, with
 * the native path kept as a fallback for dependency sets that hold native entries.
 */
export const isAffectedByChange = (
  changedFilePath: string,
  moduleId: string,
  dependencies: Set<string>
): boolean => {
  const changed = normalize(changedFilePath);
  return (
    changed === normalize(moduleId) ||
    dependencies.has(changed) ||
    dependencies.has(changedFilePath)
  );
};
