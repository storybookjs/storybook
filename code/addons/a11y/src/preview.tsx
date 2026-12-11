import type { AfterEach } from 'storybook/internal/types';

import { expect } from 'storybook/test';

import { run } from './a11yRunner.ts';
import type { A11yParameters } from './params.ts';
import { getIsVitestStandaloneRun } from './utils.ts';
import { withVisionSimulator } from './withVisionSimulator.ts';

let vitestMatchersExtended = false;

export const decorators = [withVisionSimulator];

const shouldRunA11y = ({
  parameters,
  globals,
  viewMode,
}: Pick<Parameters<AfterEach<any>>[0], 'parameters' | 'globals' | 'viewMode'>) => {
  const a11yParameter: A11yParameters | undefined = parameters.a11y;
  const a11yGlobals = globals.a11y;
  // we do not run a11y checks as part of ghost stories runs
  const isGhostStories = !!globals.ghostStories;

  return (
    viewMode === 'story' &&
    !isGhostStories &&
    a11yParameter?.disable !== true &&
    a11yParameter?.test !== 'off' &&
    a11yGlobals?.manual !== true
  );
};

export const afterEach: AfterEach<any> = Object.assign(
  async ({
    id: storyId,
    reporting,
    parameters,
    globals,
    viewMode,
  }: Parameters<AfterEach<any>>[0]) => {
    const a11yParameter: A11yParameters | undefined = parameters.a11y;

    const getMode = (): (typeof reporting)['reports'][0]['status'] => {
      switch (a11yParameter?.test) {
        case 'todo':
          return 'warning';
        case 'error':
        default:
          return 'failed';
      }
    };

    if (shouldRunA11y({ parameters, globals, viewMode })) {
      const isStandalone = getIsVitestStandaloneRun();
      try {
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
  },
  {
    [Symbol.for('storybook.internal.shouldRunAfterEach')]: shouldRunA11y,
  }
);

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
