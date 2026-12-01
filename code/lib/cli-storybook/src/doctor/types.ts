import type { JsPackageManager, PackageManagerName } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import type { PackageIssuesReport } from './getPackageIssues.ts';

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
}

export enum DiagnosticType {
  MISSING_STORYBOOK_DEPENDENCY = 'missing_storybook_dependency',
  PACKAGE_ISSUES = 'package_issues',
  UNMET_PEER_DEPENDENCIES = 'unmet_peer_dependencies',
  STORYBOOK_OVERRIDES = 'storybook_overrides',
  OUTDATED_WORKSPACE_PACKAGES = 'outdated_workspace_packages',
  CONFIGURATION_ERROR = 'configuration_error',
  DEPRECATED_PACKAGES = 'deprecated_packages',
  REMOVED_PACKAGES = 'removed_packages',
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
  packageIssues?: PackageIssuesReport;
}

export interface ProjectDoctorResults {
  configDir: string;
  status: 'healthy' | 'has_issues' | 'check_error';
  diagnostics: Record<DiagnosticType, DiagnosticStatus>;
  messages: Record<DiagnosticType, string>;
  // Kept as data so the issues of several projects merge into one list.
  packageIssues?: PackageIssuesReport;
}
