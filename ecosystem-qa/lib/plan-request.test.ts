import { describe, expect, it } from 'vitest';

import { headerOfName, planMismatch, planRequest } from './plan-request.ts';

describe('planRequest', () => {
  it('takes a line alone, so the agent writes the plan at the newest prerelease', () => {
    expect(planRequest({ line: '11.1' })).toEqual({ kind: 'line', name: '11.1', line: '11.1' });
  });

  it('takes a prerelease or a .0 release on the line as a plan of the line', () => {
    expect(planRequest({ line: '11.1', version: '11.1.0-beta.2' })).toEqual({
      kind: 'line',
      name: '11.1',
      line: '11.1',
      version: '11.1.0-beta.2',
    });
    expect(planRequest({ line: '12.0', version: '12.0.0' })).toEqual({
      kind: 'line',
      name: '12.0',
      line: '12.0',
      version: '12.0.0',
    });
  });

  it('takes a patch as a plan named after it, from the release before it to the patch', () => {
    expect(planRequest({ line: '11.0', version: '11.0.2' })).toEqual({
      kind: 'patch',
      name: '11.0.2',
      line: '11.0',
      version: '11.0.2',
      window: { from: 'v11.0.1', to: 'v11.0.2' },
    });
  });

  it('starts the window of a patch at an older release of the line', () => {
    expect(planRequest({ line: '11.0', version: '11.0.2', from: '11.0.0' })).toEqual({
      kind: 'patch',
      name: '11.0.2',
      line: '11.0',
      version: '11.0.2',
      window: { from: 'v11.0.0', to: 'v11.0.2' },
    });
  });

  it.each([
    ['10.6.0', 'from "10.6.0" is on the line 10.6, not on the line 11.0.'],
    ['11.0.2', 'from "11.0.2" is not older than the version 11.0.2.'],
    ['11.0.3', 'from "11.0.3" is not older than the version 11.0.2.'],
    ['11.0.0-rc.4', 'from "11.0.0-rc.4" is not a release such as 11.0.0.'],
    ['11.0.01', 'from "11.0.01" is not a release such as 11.0.0.'],
    ['v11.0.0', 'from "v11.0.0" is not a release such as 11.0.0.'],
    ['11.0.0; echo x', 'from "11.0.0; echo x" is not a release such as 11.0.0.'],
  ])('refuses the start %j of the patch 11.0.2', (from, refusal) => {
    expect(planRequest({ line: '11.0', version: '11.0.2', from })).toBe(refusal);
  });

  it.each(['', '11.0.0', '11.0.0-rc.4'])(
    'refuses a start for the version %j, which is no patch',
    (version) => {
      expect(planRequest({ line: '11.0', version, from: '11.0.0' })).toBe(
        'from is the start of the window of a patch, and needs a version such as 11.0.2.'
      );
    }
  );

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
    expect(planRequest({ line })).toMatch(/is not a release line such as 11\.1/);
  });

  it.each(['latest', '11.1', '11.1.0-beta.2; echo x', '11.1.0-beta..2', '11.1.0\n', '11.1.02'])(
    'refuses the version %j',
    (version) => {
      expect(planRequest({ line: '11.1', version })).toMatch(/is not a Storybook version/);
    }
  );

  it('refuses a version of another line', () => {
    expect(planRequest({ line: '11.1', version: '11.0.0-rc.1' })).toBe(
      'version "11.0.0-rc.1" is on the line 11.0, not on the line 11.1.'
    );
    expect(planRequest({ line: '11.1', version: '11.0.2' })).toBe(
      'version "11.0.2" is on the line 11.0, not on the line 11.1.'
    );
    expect(planRequest({ line: '11.1', version: '011.1.0' })).toMatch(
      /is on the line 011\.1, not on the line 11\.1/
    );
  });
});

describe('headerOfName', () => {
  it.each([
    ['11.1.md', { line: '11.1' }],
    ['11.0-since-beta.5.md', { line: '11.0' }],
    ['11.0.2.md', { line: '11.0', version: '11.0.2' }],
    ['11.0.0-rc.4.md', { line: '11.0', version: '11.0.0-rc.4' }],
    ['plan.fixture.md', undefined],
    ['11.md', undefined],
    ['11.0.2.window.json', undefined],
  ])('reads %j', (file, header) => {
    expect(headerOfName(file)).toEqual(header);
  });
});

describe('planMismatch', () => {
  const plan = {
    line: '11.0',
    version: '11.0.2',
    start: { tag: 'v11.0.1' },
    end: { tag: 'v11.0.2' },
  };

  it('accepts the plan of the line asked for, at any version when none was asked for', () => {
    expect(planMismatch(plan, { kind: 'line', name: '11.0', line: '11.0' })).toBeUndefined();
    expect(
      planMismatch(plan, {
        kind: 'patch',
        name: '11.0.2',
        line: '11.0',
        version: '11.0.2',
        window: { from: 'v11.0.1', to: 'v11.0.2' },
      })
    ).toBeUndefined();
  });

  it('refuses the plan of another line, of another version, or of another window of a patch', () => {
    expect(planMismatch(plan, { kind: 'line', name: '11.1', line: '11.1' })).toBe(
      'The plan is for the line 11.0, not for 11.1.'
    );
    expect(
      planMismatch(plan, { kind: 'line', name: '11.0', line: '11.0', version: '11.0.0-beta.2' })
    ).toBe('The plan is for the version 11.0.2, not for 11.0.0-beta.2.');
    expect(
      planMismatch(plan, {
        kind: 'patch',
        name: '11.0.2',
        line: '11.0',
        version: '11.0.2',
        window: { from: 'v11.0.0', to: 'v11.0.2' },
      })
    ).toBe('The plan has the window from v11.0.1 to v11.0.2, not from v11.0.0 to v11.0.2.');
  });
});
