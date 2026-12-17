import { describe, expect, it } from 'vitest';

import { ProjectType } from '../../../core/src/cli/project_types';
import { getInitConfigDirs, getInitDecisions, getUserDecidedFeatures } from './init-decisions';

describe('getInitDecisions', () => {
  it('answers yes for selected features, unsupported for features init could not offer, declined for features the user decided against, and not-asked for the rest', () => {
    expect(
      getInitDecisions({
        version: '9.1.22',
        selectedFeatures: new Set(['docs']),
        userDecidedFeatures: new Set(['docs', 'test']),
        unsupportedFeatures: new Set(['onboarding']),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '9.1.22' },
      test: { answer: 'declined', version: '9.1.22' },
      onboarding: { answer: 'unsupported', version: '9.1.22' },
    });
  });

  it('answers not-asked for a feature that nobody decided, for example in CI', () => {
    expect(
      getInitDecisions({
        version: '9.1.22',
        selectedFeatures: new Set(['docs', 'onboarding']),
        userDecidedFeatures: new Set(),
        unsupportedFeatures: new Set(),
      })
    ).toEqual({
      docs: { answer: 'yes', version: '9.1.22' },
      test: { answer: 'not-asked', version: '9.1.22' },
      onboarding: { answer: 'yes', version: '9.1.22' },
    });
  });
});

describe('getUserDecidedFeatures', () => {
  const base = {
    hasFeaturesFlag: false,
    skipPrompt: false,
    skippedOnboardingBefore: undefined,
    newUser: false,
    installTypePrompted: true,
  };

  it('holds every feature when a returning user answers the onboarding and install type prompts', () => {
    expect(getUserDecidedFeatures(base)).toEqual(new Set(['onboarding', 'docs', 'test']));
  });

  it('holds only onboarding for a new user, who gets the recommended features without a prompt', () => {
    expect(getUserDecidedFeatures({ ...base, newUser: true })).toEqual(new Set(['onboarding']));
  });

  it('holds onboarding when the user chose "don\'t ask again" before', () => {
    expect(
      getUserDecidedFeatures({
        ...base,
        skipPrompt: true,
        skippedOnboardingBefore: true,
        installTypePrompted: false,
      })
    ).toEqual(new Set(['onboarding']));
  });

  it('is empty when no prompt runs', () => {
    expect(
      getUserDecidedFeatures({ ...base, skipPrompt: true, installTypePrompted: false })
    ).toEqual(new Set());
  });

  it('holds every feature when the --features flag selects them', () => {
    expect(getUserDecidedFeatures({ ...base, hasFeaturesFlag: true, skipPrompt: true })).toEqual(
      new Set(['docs', 'test', 'onboarding'])
    );
  });
});

describe('getInitConfigDirs', () => {
  it('is .storybook for most project types', () => {
    expect(getInitConfigDirs(ProjectType.REACT)).toEqual([
      { configDir: '.storybook', skippedFeatures: [] },
    ]);
  });

  it('is the config dir of the Angular project', () => {
    expect(getInitConfigDirs(ProjectType.ANGULAR, 'projects/app/.storybook')).toEqual([
      { configDir: 'projects/app/.storybook', skippedFeatures: [] },
    ]);
  });

  it('marks docs and test as skipped in the React Native config dir, and test in the web one', () => {
    expect(getInitConfigDirs(ProjectType.REACT_NATIVE_AND_RNW)).toEqual([
      { configDir: '.storybook', skippedFeatures: ['test'] },
      { configDir: '.rnstorybook', skippedFeatures: ['docs', 'test'] },
    ]);
  });
});
