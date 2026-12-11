type StorybookTest = typeof import('storybook/test');

export const loadTestingLibraryDom = (): Promise<StorybookTest> => import('storybook/test');

export const loadTestingLibraryUserEvent = (): Promise<StorybookTest> => import('storybook/test');
