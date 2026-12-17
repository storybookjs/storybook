import { logger } from 'storybook/internal/node-logger';
import type { Presets } from 'storybook/internal/types';

declare global {
  var STORYBOOK_SERVICES_PRESET_PROMISE: Promise<void> | undefined;
  var STORYBOOK_SERVICES_PRESET_CLEANUPS: Array<() => void | Promise<void>> | undefined;
}

globalThis.STORYBOOK_SERVICES_PRESET_PROMISE = undefined;

/**
 * Registers a teardown callback invoked when {@link resetServicesPresetOnce} runs (e.g. when a
 * local tools SDK runtime closes) so resources created by the `services` preset do not linger.
 */
export function onServicesPresetReset(cleanup: () => void | Promise<void>): void {
  (globalThis.STORYBOOK_SERVICES_PRESET_CLEANUPS ??= []).push(cleanup);
}

/**
 * Applies the 'services' preset, but only once, as the services must not be registered multiple times.
 *
 * This is to ensure that we don't apply the preset multiple times in dev mode, which can lead to issues with the telemetry service and other services that are meant to be singletons.
 */
export async function applyServicesPresetOnce(presets: Presets): Promise<void> {
  return (globalThis.STORYBOOK_SERVICES_PRESET_PROMISE ??= presets.apply('services'));
}

/** Clears the one-shot so a later configuration load can apply the `services` preset again. */
export function resetServicesPresetOnce(): void {
  globalThis.STORYBOOK_SERVICES_PRESET_PROMISE = undefined;
  const cleanups = globalThis.STORYBOOK_SERVICES_PRESET_CLEANUPS?.splice(0) ?? [];
  for (const cleanup of cleanups) {
    Promise.resolve()
      .then(cleanup)
      .catch((error) => {
        logger.debug(`[services] Preset reset cleanup failed: ${String(error)}`);
      });
  }
}
