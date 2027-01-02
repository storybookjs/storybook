/** Finish running, finite animations in the document or an element's subtree. */
export function finishAnimations(root: Document | Element = document): void {
  const animations =
    'documentElement' in root ? root.getAnimations() : root.getAnimations({ subtree: true });

  for (const animation of animations) {
    if (
      animation.playState === 'running' &&
      animation.playbackRate !== 0 &&
      typeof animation.currentTime === 'number' &&
      Number.isFinite(animation.effect?.getComputedTiming().endTime)
    ) {
      animation.finish();
    }
  }
}
