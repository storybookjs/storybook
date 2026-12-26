import { afterEach, describe, expect, it, vi } from 'vitest';

import { isTelemetryDisabledByEnv } from './envs.ts';

describe('isTelemetryDisabledByEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { dnt: undefined, sb: undefined, expected: undefined },
    { dnt: '1', sb: undefined, expected: true },
    { dnt: 'true', sb: undefined, expected: true },
    { dnt: '0', sb: undefined, expected: undefined },
    { dnt: 'false', sb: undefined, expected: undefined },
    { dnt: '', sb: undefined, expected: undefined },
    { dnt: undefined, sb: '1', expected: true },
    { dnt: undefined, sb: '0', expected: false },
    { dnt: '0', sb: '1', expected: true },
    { dnt: '1', sb: '0', expected: true },
  ])(
    'returns $expected for DO_NOT_TRACK=$dnt and STORYBOOK_DISABLE_TELEMETRY=$sb',
    ({ dnt, sb, expected }) => {
      vi.stubEnv('DO_NOT_TRACK', dnt);
      vi.stubEnv('STORYBOOK_DISABLE_TELEMETRY', sb);

      expect(isTelemetryDisabledByEnv()).toBe(expected);
    }
  );
});
