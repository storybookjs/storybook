import type { AfterEach, BeforeEach } from 'storybook/internal/types';

import { waitForAnimations } from 'storybook/preview-api';
import { expect } from 'storybook/test';

import { recordRenderedParameters, run } from './a11yRunner.ts';
import type { A11yParameters } from './params.ts';
import { getIsVitestStandaloneRun } from './utils.ts';
import { withVisionSimulator } from './withVisionSimulator.ts';

let vitestMatchersExtended = false;

/**
 * Same check as core's `isTestEnvironment()`, which is not exported from `storybook/preview-api`.
 * It is the condition under which core pauses animations instead of waiting for them.
 */
const isVitestBrowserMode = () => {
  // @ts-expect-error This property exists in Vitest browser mode
  return !!globalThis.__vitest_browser__;
};

export const decorators = [withVisionSimulator];

export const beforeEach: BeforeEach<any> = ({ id, parameters }) => {
  recordRenderedParameters(id, parameters.a11y);
};

export const afterEach: AfterEach<any> = async ({
  id: storyId,
  reporting,
  parameters,
  globals,
  viewMode,
  abortSignal,
}) => {
  const a11yParameter: A11yParameters | undefined = parameters.a11y;
  const a11yGlobals = globals.a11y;
  // we do not run a11y checks as part of ghost stories runs
  const isGhostStories = !!globals.ghostStories;

  const shouldRunEnvironmentIndependent =
    !isGhostStories &&
    a11yParameter?.disable !== true &&
    a11yParameter?.test !== 'off' &&
    a11yGlobals?.manual !== true;

  const getMode = (): (typeof reporting)['reports'][0]['status'] => {
    switch (a11yParameter?.test) {
      case 'todo':
        return 'warning';
      case 'error':
      default:
        return 'failed';
    }
  };

  if (shouldRunEnvironmentIndependent && viewMode === 'story') {
    const isStandalone = getIsVitestStandaloneRun();
    try {
      // Decorator effects, such as the one applying `globals.backgrounds`, run once the story has
      // rendered and can start CSS transitions, so axe would read colors mid-transition. In Vitest
      // browser mode core makes transitions instant instead, so waiting there would only slow
      // every test down.
      if (!isVitestBrowserMode()) {
        await waitForAnimations(abortSignal);
        // The story was torn down while waiting, so its result would be discarded anyway.
        if (abortSignal.aborted) {
          return;
        }
      }
      const result = await run(
        isStandalone
          ? {
              ...a11yParameter,
              options: {
                ...a11yParameter?.options,
                resultTypes: a11yParameter?.options?.resultTypes ?? ['violations', 'incomplete'],
              },
            }
          : a11yParameter,
        storyId
      );

      if (result) {
        const hasViolations = (result?.violations.length ?? 0) > 0;

        reporting.addReport({
          type: 'a11y',
          version: 1,
          result,
          status: hasViolations ? getMode() : 'passed',
        });

        /**
         * When Vitest is running outside of Storybook, we need to throw an error to fail the test
         * run when there are accessibility issues.
         *
         * @todo In the future, we want to always throw an error when there are accessibility
         *   issues. This is a temporary solution. Later, portable stories and Storybook should
         *   implement proper try catch handling.
         */
        if (isStandalone) {
          if (hasViolations && getMode() === 'failed') {
            if (!vitestMatchersExtended) {
              // @ts-expect-error (unknown why vitest-axe is not typed correctly)
              const { toHaveNoViolations } = await import('vitest-axe/matchers');
              expect.extend({ toHaveNoViolations });
              vitestMatchersExtended = true;
            }

            // @ts-expect-error - todo - fix type extension of expect from storybook/test
            expect(result).toHaveNoViolations();
          }
        }
      }
      /**
       * @todo Later we don't want to catch errors here. Instead, we want to throw them and let
       *   Storybook/portable stories handle them on a higher level.
       */
    } catch (e) {
      reporting.addReport({
        type: 'a11y',
        version: 1,
        result: {
          error: e,
        },
        status: 'failed',
      });

      if (isStandalone) {
        throw e;
      }
    }
  }
};

export const initialGlobals = {
  a11y: {
    manual: false,
  },
  vision: undefined,
};

export const parameters = {
  a11y: {
    test: 'todo',
  } as A11yParameters,
};
