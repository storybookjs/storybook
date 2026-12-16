import type { ProjectRecordDecision, SemVer } from '../../../core/src/common';
import type { GeneratorFeature } from './generators/types';

/** The features that `init` in Storybook 8.6 knows. Later majors add more. */
const FEATURES: GeneratorFeature[] = ['docs', 'test'];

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
    FEATURES.map((feature) => [feature, { answer: answerFor(feature), version }])
  );
}
