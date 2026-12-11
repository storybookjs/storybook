/**
 * Storybook wraps `expect`, `userEvent` and Testing Library, and runs every story through its own
 * render pipeline. A failing call therefore sits behind frames inside Storybook's own bundles,
 * which push the failing line in the story far down the stack trace Vitest reports.
 *
 * These patterns match those bundles in the shapes a frame can take: the published package layout
 * after source maps are applied, and the pre-bundled dependency files Vite serves when no source
 * map is available.
 */
const INTERNAL_FRAME_PATTERNS = [
  /[\\/]storybook[\\/]dist[\\/]/,
  /[\\/]@storybook[\\/][^\\/]+[\\/]dist[\\/]/,
  /[\\/]deps[\\/]@?storybook[@_]/,
];

export function isStorybookInternalFrame(file: string | undefined): boolean {
  return !!file && INTERNAL_FRAME_PATTERNS.some((pattern) => pattern.test(file));
}
