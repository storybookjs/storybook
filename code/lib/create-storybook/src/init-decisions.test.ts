import { describe, expect, it } from 'vitest';

import { getInitDecisions } from './init-decisions';

describe('getInitDecisions', () => {
  it('records only the features that init in 8.6 knows', () => {
    expect(
      getInitDecisions({
        version: '8.6.20',
        selectedFeatures: new Set(['docs', 'test']),
        userDecidedFeatures: new Set(),
        unsupportedFeatures: new Set(),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '8.6.20' },
      test: { answer: 'yes', version: '8.6.20' },
    });
  });

  it('answers unsupported before declined, and not-asked when nobody decided', () => {
    expect(
      getInitDecisions({
        version: '8.6.20',
        selectedFeatures: new Set(),
        userDecidedFeatures: new Set(['docs', 'test']),
        unsupportedFeatures: new Set(['test']),
      })
    ).toEqual({
      docs: { answer: 'declined', version: '8.6.20' },
      test: { answer: 'unsupported', version: '8.6.20' },
    });

    expect(
      getInitDecisions({
        version: '8.6.20',
        selectedFeatures: new Set(['docs']),
        userDecidedFeatures: new Set(),
        unsupportedFeatures: new Set(),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '8.6.20' },
      test: { answer: 'not-asked', version: '8.6.20' },
    });
  });
});
