import { describe, expect, it } from 'vitest';

import { planMismatch, planRequest } from './plan-request.ts';

describe('planRequest', () => {
  it('takes a line alone, so the agent writes the plan at the newest prerelease', () => {
    expect(planRequest('11.1', '')).toEqual({ line: '11.1' });
  });

  it('takes a version on the line', () => {
    expect(planRequest('11.1', '11.1.0-beta.2')).toEqual({
      line: '11.1',
      version: '11.1.0-beta.2',
    });
    expect(planRequest('12.0', '12.0.0')).toEqual({ line: '12.0', version: '12.0.0' });
  });

  it.each([
    '11.1; echo x',
    '11',
    '11.1.0',
    'v11.1',
    '11.1\n',
    ' 11.1',
    '011.1',
    '11.01',
    '',
    '$(id)',
  ])('refuses the line %j', (line) => {
    expect(planRequest(line, '')).toMatch(/is not a release line such as 11\.1/);
  });

  it.each(['latest', '11.1', '11.1.0-beta.2; echo x', '11.1.0-beta..2', '11.1.0\n'])(
    'refuses the version %j',
    (version) => {
      expect(planRequest('11.1', version)).toMatch(/is not a Storybook version/);
    }
  );

  it('refuses a version of another line', () => {
    expect(planRequest('11.1', '11.0.0-rc.1')).toBe(
      'version "11.0.0-rc.1" is on the line 11.0, not on the line 11.1.'
    );
    expect(planRequest('11.1', '011.1.0')).toMatch(/is on the line 011\.1, not on the line 11\.1/);
  });
});

describe('planMismatch', () => {
  const plan = { line: '11.0', version: '11.0.0-beta.3' };

  it('accepts the plan of the line asked for, at any version when none was asked for', () => {
    expect(planMismatch(plan, { line: '11.0' })).toBeUndefined();
    expect(planMismatch(plan, { line: '11.0', version: '11.0.0-beta.3' })).toBeUndefined();
  });

  it('refuses the plan of another line, or of another version than the one asked for', () => {
    expect(planMismatch(plan, { line: '11.1' })).toBe(
      'The plan is for the line 11.0, not for 11.1.'
    );
    expect(planMismatch(plan, { line: '11.0', version: '11.0.0-beta.2' })).toBe(
      'The plan is for the version 11.0.0-beta.3, not for 11.0.0-beta.2.'
    );
  });
});
