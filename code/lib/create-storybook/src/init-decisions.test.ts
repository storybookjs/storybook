import { describe, expect, it } from 'vitest';

import { Feature } from 'storybook/internal/types';

import { getInitDecisions } from './init-decisions.ts';

describe('getInitDecisions', () => {
  it('answers yes for selected features, unavailable for features init could not offer, and no for the rest', () => {
    expect(
      getInitDecisions({
        version: '11.0.1',
        selectedFeatures: new Set([Feature.DOCS, Feature.TEST]),
        userDecidedFeatures: new Set([Feature.DOCS, Feature.A11Y, Feature.TEST]),
        unavailableFeatures: new Set([Feature.TEST, Feature.AI]),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '11.0.1', by: 'user' },
      test: { answer: 'yes', version: '11.0.1', by: 'user' },
      onboarding: { answer: 'no', version: '11.0.1', by: 'default' },
      a11y: { answer: 'no', version: '11.0.1', by: 'user' },
      ai: { answer: 'unavailable', version: '11.0.1' },
    });
  });
});
