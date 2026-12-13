/**
 * `optimizeViteDeps` entries that name React packages. Addon-docs registers
 * these for its MDX/blocks rendering, and the Vitest plugin adds
 * `react-dom/test-utils` for React frameworks. In a Preact project without
 * React installed, Vite's dependency optimizer cannot resolve them (the
 * `react` -> `preact/compat` alias does not apply to optimizer scanning), so
 * every run warns about unresolvable entries in `optimizeDeps.include`.
 */
const REACT_OPTIMIZE_DEPS = ['react', 'react-dom', '@storybook/react-dom-shim'];

const isReactOptimizeDep = (entry: string) => {
  // Entries can be nested dependency paths, e.g.
  // `@storybook/addon-docs > @storybook/react-dom-shim`.
  const name = entry.split('>').pop()?.trim() ?? entry;
  return REACT_OPTIMIZE_DEPS.some((dep) => name === dep || name.startsWith(`${dep}/`));
};

export const isPreactFramework = (frameworkName: string | undefined) =>
  frameworkName?.includes('preact') ?? false;

/**
 * Drop React-only `optimizeDeps.include` entries for Preact frameworks,
 * keeping everything else (including Preact's own entries and addon-docs
 * entries that resolve through addon-docs' own dependencies).
 */
export const filterOptimizeDepsForFramework = (
  frameworkName: string | undefined,
  include: string[] | undefined
): string[] | undefined => {
  if (!include || !isPreactFramework(frameworkName)) {
    return include;
  }
  return include.filter((entry) => !isReactOptimizeDep(entry));
};
