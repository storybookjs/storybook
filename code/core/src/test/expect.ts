/* eslint-disable @typescript-eslint/ban-ts-comment */
import * as matchers from '@testing-library/jest-dom/matchers';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

import type {
  AsymmetricMatchersContaining,
  ChaiMockAssertion,
  ExpectStatic,
  JestAssertion,
  MatcherState,
  MatchersObject,
} from '@vitest/expect';
import {
  GLOBAL_EXPECT,
  JestAsymmetricMatchers,
  JestChaiExpect,
  JestExtend,
  customMatchers,
  getState,
  setState,
} from '@vitest/expect';
import type { MockInstance } from '@vitest/spy';
import * as chai from 'chai';

// The public types below avoid `ExpectStatic`, which extends Chai's global `Chai.ExpectStatic`: the
// declarations of storybook/test inline these types, and must not need `@types/chai` installed.
// `resolves` and `rejects` are redefined by `Assertion` below, and Vitest's own types for them are
// based on Chai's assertion type.
type Matchers<T> = Omit<JestAssertion<Promise<void>, T>, 'resolves' | 'rejects'> &
  Pick<ChaiMockAssertion<Promise<void>, T>, keyof typeof jestAliases> &
  TestingLibraryMatchers<
    ReturnType<AsymmetricMatchersContaining['stringContaining']>,
    Promise<void>
  >;

// We only expose the jest compatible API for now
export interface Assertion<T> extends Matchers<T> {
  toHaveBeenCalledOnce(): Promise<void>;
  toHaveBeenCalledExactlyOnceWith<E extends any[]>(...args: E): Promise<void>;
  toHaveBeenCalledBefore(mock: MockInstance, failIfNoFirstInvocation?: boolean): Promise<void>;
  toHaveBeenCalledAfter(mock: MockInstance, failIfNoFirstInvocation?: boolean): Promise<void>;
  toHaveResolved(): Promise<void>;
  toHaveResolvedTimes(times: number): Promise<void>;
  toHaveResolvedWith<E>(value: E): Promise<void>;
  toHaveLastResolvedWith<E>(value: E): Promise<void>;
  toHaveNthResolvedWith<E>(nthCall: number, value: E): Promise<void>;
  toBeTypeOf(
    expected:
      | 'bigint'
      | 'boolean'
      | 'function'
      | 'number'
      | 'object'
      | 'string'
      | 'symbol'
      | 'undefined'
  ): Promise<void>;
  toSatisfy<E>(matcher: (value: E) => boolean, message?: string): Promise<void>;
  resolves: Assertion<T>;
  rejects: Assertion<T>;
  not: Assertion<T>;
}

export interface Expect extends AsymmetricMatchersContaining {
  <T>(actual: T, message?: string): Assertion<T>;
  unreachable(message?: string): Promise<never>;
  soft<T>(actual: T, message?: string): Assertion<T>;
  extend(expects: MatchersObject): void;
  assertions(expected: number): Promise<void>;
  hasAssertions(): Promise<void>;
  anything(): any;
  any(constructor: unknown): any;
  getState(): MatcherState;
  setState(state: Partial<MatcherState>): void;
  not: AsymmetricMatchersContaining;
}

/**
 * Jest's aliases of mock matchers. Vitest 4 moved them from `JestChaiExpect` into its Chai-style
 * assertions, which storybook/test does not register: those also add getters such as `called`.
 */
const jestAliases = {
  lastCalledWith: 'toHaveBeenLastCalledWith',
  nthCalledWith: 'toHaveBeenNthCalledWith',
  lastReturnedWith: 'toHaveLastReturnedWith',
  nthReturnedWith: 'toHaveNthReturnedWith',
} as const;

const JestAliases: Chai.ChaiPlugin = (chai, utils) => {
  for (const [alias, matcher] of Object.entries(jestAliases)) {
    utils.addMethod(chai.Assertion.prototype, alias, function (this: object, ...args: unknown[]) {
      return (chai.Assertion.prototype as unknown as Record<string, Function>)[matcher].apply(
        this,
        args
      );
    });
  }
};

export function createExpect() {
  chai.use(JestExtend);
  chai.use(JestChaiExpect);
  chai.use(JestAsymmetricMatchers);
  chai.use(JestAliases);

  const expect = ((value: unknown, message?: string) => {
    const { assertionCalls } = getState(expect);
    setState({ assertionCalls: assertionCalls + 1, soft: false }, expect);
    return chai.expect(value, message);
  }) as ExpectStatic;

  Object.assign(expect, chai.expect);

  // The below methods are added to make chai jest compatible

  expect.getState = () => getState<MatcherState>(expect);
  expect.setState = (state) => setState(state as Partial<MatcherState>, expect);

  // @ts-expect-error chai.extend is not typed
  expect.extend = (expects: MatchersObject) => chai.expect.extend(expect, expects);

  // @ts-ignore tsup borks here for some reason
  expect.soft = (...args) => {
    // @ts-ignore tsup borks here for some reason
    const assert = expect(...args);
    expect.setState({
      soft: true,
    });
    return assert;
  };

  expect.extend(customMatchers);

  // @ts-ignore tsup borks here for some reason
  expect.unreachable = (message?: string): never => {
    chai.assert.fail(`expected${message ? ` "${message}" ` : ' '}not to be reached`);
  };

  function assertions(expected: number) {
    const errorGen = () =>
      new Error(
        `expected number of assertions to be ${expected}, but got ${
          expect.getState().assertionCalls
        }`
      );

    if ('captureStackTrace' in Error && typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(errorGen(), assertions);
    }

    expect.setState({
      expectedAssertionsNumber: expected,
      expectedAssertionsNumberErrorGen: errorGen,
    });
  }

  function hasAssertions() {
    const error = new Error('expected any number of assertion, but got none');

    if ('captureStackTrace' in Error && typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(error, hasAssertions);
    }

    expect.setState({
      isExpectingAssertions: true,
      isExpectingAssertionsError: error,
    });
  }

  setState<MatcherState>(
    {
      // this should also add "snapshotState" that is added conditionally
      assertionCalls: 0,
      isExpectingAssertions: false,
      isExpectingAssertionsError: null,
      expectedAssertionsNumber: null,
      expectedAssertionsNumberErrorGen: null,
    },
    expect
  );

  chai.util.addMethod(expect, 'assertions', assertions);
  chai.util.addMethod(expect, 'hasAssertions', hasAssertions);
  expect.extend(matchers);

  return expect as unknown as Expect;
}

let initializedExpect: Expect | undefined;

const getExpect = (): Expect => {
  if (!initializedExpect) {
    initializedExpect = createExpect();
    // @vitest/expect expects this to be set
    Object.defineProperty(globalThis, GLOBAL_EXPECT, {
      value: initializedExpect,
      writable: true,
      configurable: true,
    });
  }
  return initializedExpect;
};

// Lazily initialize Chai plugins and jest-dom matchers on first use so story files that never
// call `expect` do not pay for registering ~100 matchers on every test iframe load.
const expect = new Proxy(function expect() {} as unknown as Expect, {
  apply(_target, thisArg, argArray) {
    return Reflect.apply(getExpect(), thisArg, argArray);
  },
  get(_target, prop) {
    return Reflect.get(getExpect(), prop);
  },
  set(_target, prop, value) {
    return Reflect.set(getExpect(), prop, value);
  },
  has(_target, prop) {
    return Reflect.has(getExpect(), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(getExpect());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(getExpect(), prop);
  },
});

export { expect };
