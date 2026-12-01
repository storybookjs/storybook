import type { JsPackageManager } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

export interface AutoblockOptions {
  packageManager: JsPackageManager;
  mainConfig: StorybookConfigRaw;
  mainConfigPath: string;
  configDir: string;
  previewConfigPath?: string;
  storiesPaths: string[];
}

export type BlockerCheckResult<T> = T | false;

export type BlockerModule<T> = Promise<{ blocker: Blocker<T, BlockerMessages> }>;

export type AutoblockerResult<T> = {
  result: BlockerCheckResult<T>;
  blocker: Blocker<T, BlockerMessages>;
};

export interface BlockerMessage {
  /** The title of the blocker. */
  title: string;
  /** The message of the blocker. */
  message: string;
  /** A link to the documentation for the blocker. */
  link?: string;
}

/** One message, or one message per finding when a blocker found several. */
export type BlockerMessages = BlockerMessage | readonly BlockerMessage[];

export interface Blocker<T, M extends BlockerMessages = BlockerMessage> {
  /** A unique string to identify the blocker with. */
  id: string;
  /**
   * Check if the blocker should block.
   *
   * @param context
   * @returns A truthy value to activate the block, return false to proceed.
   */
  check: (options: AutoblockOptions) => Promise<BlockerCheckResult<T>>;
  /**
   * Format a message to be printed to the log-file.
   *
   * @param context
   * @param data Returned from the check method.
   * @returns The message to print, or one message per finding when the blocker found several.
   */
  log: (data: T) => M;
  /**
   * Describe the findings for the telemetry sent when blockers stop an upgrade. Return only names
   * Storybook chose, never names from the user's project.
   */
  telemetry?: (data: T) => string[];
}

export function createBlocker<T, M extends BlockerMessages = BlockerMessage>(block: Blocker<T, M>) {
  return block;
}
