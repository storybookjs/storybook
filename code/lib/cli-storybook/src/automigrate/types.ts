import type { JsPackageManager, PackageManagerName } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import type { FixFiles } from './fix-files.ts';
import type { FixTransform, ProjectPaths } from './pipeline.ts';

export interface CheckOptions {
  packageManager: JsPackageManager;
  configDir?: string;
  mainConfig: StorybookConfigRaw;
  storybookVersion: string;
  /** Version installed before the upgrade. Only set when running as part of `storybook upgrade`. */
  beforeVersion?: string;
  /**
   * The user named this fix explicitly (`storybook automigrate <fixId>` or `storybook upgrade
   * --features <flag>`). Opt-in fixes may treat this as consent and skip their own gating.
   */
  requested?: boolean;
  previewConfigPath?: string;
  mainConfigPath?: string;
  storiesPaths: string[];
  /**
   * The other projects that this run checks, such as the other Storybooks of a monorepo during
   * `storybook upgrade`. Each one runs the fixes in its own pass, so a fix that scans the whole
   * workspace can leave their files to them.
   */
  otherProjects?: (ProjectPaths & { mainConfig: StorybookConfigRaw })[];
  files: Pick<FixFiles, 'read'>;
}

export interface RunOptions<ResultType> {
  packageManager: JsPackageManager;
  result: ResultType;
  /** File edits the runner writes once `run` resolves, and discards when it throws. */
  files: FixFiles;
  mainConfigPath: string;
  previewConfigPath?: string;
  mainConfig: StorybookConfigRaw;
  configDir: string;
  skipInstall?: boolean;
  storybookVersion: string;
  storiesPaths: string[];
  /** Skip prompts and use defaults (from --yes flag) */
  yes?: boolean;
  /**
   * Collector for core addons whose postinstall configuration must run AFTER dependencies are
   * installed. A fix that adds a core addon via `add(..., { skipPostinstall: true })` pushes the
   * addon name here; the runner configures them once `installDependencies` has completed, mirroring
   * CLI init's install-then-configure ordering. Deferral is required because an addon's postinstall
   * hook can only be resolved once the package is on disk, and automigrate batches installs to the
   * end of the run.
   */
  addonsToPostinstall?: string[];
}

/**
 * PromptType defines how the user will be prompted to apply an automigration fix
 *
 * - Auto: the fix will be applied automatically
 * - Manual: the user will be prompted to apply the fix
 * - Notification: the user will be notified about some changes. A fix isn't required, though
 * - Command: the fix will only be applied when specified directly by its id
 */
export type Prompt = 'auto' | 'manual' | 'notification' | 'command';

type Check<ResultType> = (options: CheckOptions) => Promise<ResultType | null>;

type BaseFix<ResultType = any> = {
  id: string;
  /**
   * Keep the prompt message short and concise. `storybook automigrate` passes the check result, for
   * example to list the files the fix changes; the multi-project selection does not.
   */
  prompt: (result?: ResultType) => string;
  /** Whether the automigration is selected by default when the user is prompted. */
  defaultSelected?: boolean;
  link?: string;
  /**
   * Warning logged once when the user declines this fix at the prompt or leaves it unselected in
   * the multi-project prompt. A function receives the project's package manager, so the warning
   * can carry a package-manager-specific command. A fix that cancels itself from `run` logs its
   * own guidance instead, so no skip warning is printed and the doctor still reports its
   * deprecation (see `getWarnedFixIds`).
   */
  skipWarning?: string | ((packageManager: JsPackageManager) => string);
};

type PromptType<ResultType = any, T = Prompt> =
  | T
  | ((result: ResultType) => Promise<Prompt> | Prompt);

export type TransformOptions<ResultType> = Omit<CheckOptions, 'files' | 'requested'> & {
  result: ResultType;
};

/**
 * Resolve `false` to decline, for example when the user cancels a prompt: the runner then discards
 * the fix's `files` edits, skips its hooks, and reports it as skipped.
 */
type Run<ResultType> = (options: RunOptions<ResultType>) => Promise<void | false>;

/**
 * Create the fix's per-file hooks for one project. The runner calls it once per project and pass
 * (detection, then apply), so the hooks may keep state across the files of that pass.
 */
type Transform<ResultType> = (options: TransformOptions<ResultType>) => FixTransform[];

export type Fix<ResultType = any> =
  | ({
      promptType?: PromptType<ResultType, 'auto'>;
    } & (
      | {
          /**
           * File edits, applied in one read-transform-write pass shared by all selected fixes. A
           * fix with only `transform` applies when its hooks would change a file.
           */
          transform: Transform<ResultType>;
          /** Gate the fix before its hooks run; defaults to applying whenever the hooks change a file. */
          check?: Check<ResultType>;
          /** Work after the file pass that is not a file edit, such as dependency changes. */
          run?: Run<ResultType>;
        }
      | { transform?: undefined; check: Check<ResultType>; run: Run<ResultType> }
    ) &
      BaseFix<ResultType>)
  | ({
      promptType: PromptType<ResultType, 'manual' | 'notification'>;
      check: Check<ResultType>;
      transform?: never;
      run?: never;
    } & BaseFix<ResultType>);

export type CommandFixRunOptions = Omit<RunOptions<null>, 'files' | 'addonsToPostinstall'> & {
  dryRun?: boolean;
  /** Glob pattern for story files (for csf-factories codemod) */
  glob?: string;
};

export type CommandFix = {
  promptType: 'command';
  run: (options: CommandFixRunOptions) => Promise<void>;
} & Omit<BaseFix, 'prompt'>;

export type FixId = string;

export enum PreCheckFailure {
  UNDETECTED_SB_VERSION = 'undetected_sb_version',
  MAINJS_NOT_FOUND = 'mainjs_not_found',
  MAINJS_EVALUATION = 'mainjs_evaluation_error',
}

export interface AutofixOptions extends Omit<AutofixOptionsFromCLI, 'packageManager'> {
  packageManager: JsPackageManager;
  mainConfigPath: string;
  previewConfigPath?: string;
  mainConfig: StorybookConfigRaw;
  storybookVersion: string;
  /** Whether the migration is part of an upgrade. */
  isUpgrade: boolean;
  isLatest: boolean;
  storiesPaths: string[];
}
export interface AutofixOptionsFromCLI {
  fixId?: FixId;
  list?: boolean;
  fixes?: Fix[];
  yes?: boolean;
  packageManager?: PackageManagerName;
  dryRun?: boolean;
  configDir: string;
  skipInstall?: boolean;
  hideMigrationSummary?: boolean;
  skipDoctor?: boolean;
  /** Glob pattern for story files (for csf-factories codemod) */
  glob?: string;
}

export enum FixStatus {
  CHECK_FAILED = 'check_failed',
  UNNECESSARY = 'unnecessary',
  MANUAL_SUCCEEDED = 'manual_succeeded',
  MANUAL_SKIPPED = 'manual_skipped',
  SKIPPED = 'skipped',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

/**
 * The fix ids whose `skipWarning` was actually printed this run: fixes the user declined at the
 * prompt or left unselected in the multi-project prompt. A fix that cancelled itself from `run` is
 * skipped without a warning, so it is not warned and the doctor still reports its deprecation. A
 * dry run printed no warning, so it returns `undefined` and the doctor owns the deprecation.
 */
export const getWarnedFixIds = (
  fixResults: Record<FixId, FixStatus>,
  { cancelledFixIds = [], dryRun }: { cancelledFixIds?: FixId[]; dryRun?: boolean } = {}
): FixId[] | undefined =>
  dryRun
    ? undefined
    : Object.entries(fixResults)
        .filter(([id, status]) => status === FixStatus.SKIPPED && !cancelledFixIds.includes(id))
        .map(([id]) => id);

export type FixSummary = {
  skipped: FixId[];
  manual: FixId[];
  succeeded: FixId[];
  failed: Record<FixId, string>;
};
