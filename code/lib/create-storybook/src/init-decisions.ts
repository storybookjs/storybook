import type { ProjectRecordDecision } from 'storybook/internal/common';
import { Feature } from 'storybook/internal/types';

export function getInitDecisions({
  version,
  selectedFeatures,
  userDecidedFeatures,
  unavailableFeatures,
}: {
  version: string;
  selectedFeatures: Set<Feature>;
  userDecidedFeatures: Set<Feature>;
  unavailableFeatures: Set<Feature>;
}): Record<string, ProjectRecordDecision> {
  return Object.fromEntries(
    Object.values(Feature).map((feature): [string, ProjectRecordDecision] => {
      if (!selectedFeatures.has(feature) && unavailableFeatures.has(feature)) {
        return [feature, { answer: 'unavailable', version }];
      }
      return [
        feature,
        {
          answer: selectedFeatures.has(feature) ? 'yes' : 'no',
          version,
          by: userDecidedFeatures.has(feature) ? 'user' : 'default',
        },
      ];
    })
  );
}
