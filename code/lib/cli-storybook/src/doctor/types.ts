import type { JsPackageManager, PackageManagerName } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

export interface DoctorOptions {
  configDir?: string;
  packageManager?: PackageManagerName;
  /** Automigrations whose skip warning was printed this run; the doctor stays silent about their deprecations. */
  warnedFixIds?: string[];
}

export interface DiagnosticMessage {
  title: string;
  message: string;
}

export interface ProjectDoctorData {
  configDir: string;
  packageManager: JsPackageManager;
  storybookVersion?: string;
  mainConfig: StorybookConfigRaw;
  configurationError?: DiagnosticMessage;
  /** Automigrations whose skip warning was printed this run; the doctor stays silent about their deprecations. */
  warnedFixIds?: string[];
  /** Set by `upgrade --dry-run`: no package.json was bumped, so they still declare the old version. */
  dryRun?: boolean;
}

export enum DiagnosticType {
  MISSING_STORYBOOK_DEPENDENCY = 'missing_storybook_dependency',
  INCOMPATIBLE_PACKAGES = 'incompatible_packages',
  STORYBOOK_OVERRIDES = 'storybook_overrides',
  OUTDATED_WORKSPACE_PACKAGES = 'outdated_workspace_packages',
  MISMATCHING_VERSIONS = 'mismatching_versions',
  DUPLICATED_DEPENDENCIES = 'duplicated_dependencies',
  CONFIGURATION_ERROR = 'configuration_error',
  DEPRECATED_PACKAGES = 'deprecated_packages',
}

export enum DiagnosticStatus {
  PASSED = 'passed',
  HAS_ISSUES = 'has_issues',
  CHECK_ERROR = 'check_error',
}

export type DiagnosticDoctorData = {
  configDir: string;
};

export interface DiagnosticResult {
  type: DiagnosticType;
  title: string;
  message: string;
  projects: DiagnosticDoctorData[];
}

export interface DoctorCheckResult extends DiagnosticMessage {
  type: DiagnosticType;
  project: DiagnosticDoctorData;
}

export interface ProjectDoctorResults {
  configDir: string;
  status: 'healthy' | 'has_issues' | 'check_error';
  diagnostics: Record<DiagnosticType, DiagnosticStatus>;
  messages: Record<DiagnosticType, string>;
}
