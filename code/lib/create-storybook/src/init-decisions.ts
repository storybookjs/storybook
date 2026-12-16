import type { ProjectRecordDecision, SemVer } from 'storybook/internal/common';

import { ProjectType } from '../../../core/src/cli/project_types';
import type { GeneratorFeature } from './generators/types';

/** The feature ids that `init` of this version knows and records. */
export const INIT_FEATURES: GeneratorFeature[] = ['docs', 'test', 'onboarding'];

export function getInitDecisions({
  version,
  selectedFeatures,
  userDecidedFeatures,
  unsupportedFeatures,
}: {
  version: SemVer;
  selectedFeatures: Set<GeneratorFeature>;
  userDecidedFeatures: Set<GeneratorFeature>;
  unsupportedFeatures: Set<GeneratorFeature>;
}): Record<string, ProjectRecordDecision> {
  const answerFor = (feature: GeneratorFeature): ProjectRecordDecision['answer'] => {
    if (selectedFeatures.has(feature)) {
      return 'yes';
    }
    if (unsupportedFeatures.has(feature)) {
      return 'unsupported';
    }
    return userDecidedFeatures.has(feature) ? 'declined' : 'not-asked';
  };
  return Object.fromEntries(
    INIT_FEATURES.map((feature) => [feature, { answer: answerFor(feature), version }])
  );
}

/**
 * The features that a prompt or the `--features` flag decided, not a default. The onboarding prompt
 * decides onboarding, also when the user chose "don't ask again" before. The install type prompt
 * decides docs and test.
 */
export function getUserDecidedFeatures({
  hasFeaturesFlag,
  skipPrompt,
  skippedOnboardingBefore,
  newUser,
  installTypePrompted,
}: {
  hasFeaturesFlag: boolean;
  skipPrompt: boolean;
  skippedOnboardingBefore: boolean | undefined;
  newUser: boolean;
  installTypePrompted: boolean;
}): Set<GeneratorFeature> {
  if (hasFeaturesFlag) {
    return new Set(INIT_FEATURES);
  }
  const decided = new Set<GeneratorFeature>();
  if ((!skipPrompt && !skippedOnboardingBefore) || skippedOnboardingBefore === true) {
    decided.add('onboarding');
  }
  if (!newUser && installTypePrompted) {
    decided.add('docs').add('test');
  }
  return decided;
}

/**
 * The config dirs that `init` set up for a project type, with the features that the setup of each
 * one cannot add. React Native gets no docs addon, and `init` adds the test addon to neither
 * Storybook of a React Native project.
 */
export function getInitConfigDirs(
  projectType: ProjectType,
  angularConfigDir?: string
): { configDir: string; skippedFeatures: GeneratorFeature[] }[] {
  switch (projectType) {
    case ProjectType.REACT_NATIVE:
      return [{ configDir: '.rnstorybook', skippedFeatures: ['docs', 'test'] }];
    case ProjectType.REACT_NATIVE_AND_RNW:
      return [
        { configDir: '.storybook', skippedFeatures: ['test'] },
        { configDir: '.rnstorybook', skippedFeatures: ['docs', 'test'] },
      ];
    case ProjectType.ANGULAR:
      return [{ configDir: angularConfigDir || '.storybook', skippedFeatures: [] }];
    default:
      return [{ configDir: '.storybook', skippedFeatures: [] }];
  }
}
