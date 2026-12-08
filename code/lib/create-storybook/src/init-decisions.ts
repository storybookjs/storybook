import type { ProjectRecordDecision, SemVer } from 'storybook/internal/common';
import { Feature } from 'storybook/internal/types';

export function getInitDecisions({
  version,
  selectedFeatures,
  userDecidedFeatures,
  unsupportedFeatures,
}: {
  version: SemVer;
  selectedFeatures: Set<Feature>;
  userDecidedFeatures: Set<Feature>;
  unsupportedFeatures: Set<Feature>;
}): Record<string, ProjectRecordDecision> {
  const answerFor = (feature: Feature): ProjectRecordDecision['answer'] => {
    if (selectedFeatures.has(feature)) {
      return 'yes';
    }
    if (unsupportedFeatures.has(feature)) {
      return 'unsupported';
    }
    return userDecidedFeatures.has(feature) ? 'declined' : 'not-asked';
  };
  return Object.fromEntries(
    Object.values(Feature).map((feature) => [feature, { answer: answerFor(feature), version }])
  );
}
