import { describe, expect, it } from 'vitest';

import { Feature } from 'storybook/internal/types';

import { getInitDecisions } from './init-decisions.ts';

describe('getInitDecisions', () => {
  it('answers yes for selected features, unsupported for features init could not offer, declined for features the user decided against, and not-asked for the rest', () => {
    expect(
      getInitDecisions({
        version: '11.0.1',
        selectedFeatures: new Set([Feature.DOCS, Feature.TEST]),
        userDecidedFeatures: new Set([Feature.DOCS, Feature.A11Y, Feature.TEST, Feature.AI]),
        unsupportedFeatures: new Set([Feature.TEST, Feature.AI]),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '11.0.1' },
      test: { answer: 'yes', version: '11.0.1' },
      onboarding: { answer: 'not-asked', version: '11.0.1' },
      a11y: { answer: 'declined', version: '11.0.1' },
      ai: { answer: 'unsupported', version: '11.0.1' },
    });
  });
});
