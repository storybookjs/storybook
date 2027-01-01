/**
 * Name of the environment variable that carries the Angular builder options from the Storybook
 * process to the Vitest child process.
 *
 * It must not start with `STORYBOOK_`: Storybook hands every variable with that prefix to the
 * manager and preview bundles, and these options hold paths of the build machine.
 */
export const BUILDER_OPTIONS_ENV = 'SB_ANGULAR_BUILDER_OPTIONS_JSON';
