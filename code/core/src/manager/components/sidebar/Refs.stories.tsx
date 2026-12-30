import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, screen, spyOn, userEvent, waitFor, within } from 'storybook/test';
import { dedent } from 'ts-dedent';

import { standardData as standardHeaderData } from './Heading.stories.tsx';
import { IconSymbols } from './IconSymbols.tsx';
import { Ref } from './Refs.tsx';
import { mockDataset } from './mockdata.ts';
import type { RefType } from './types.ts';

const managerContext = {
  state: { docsOptions: {} },
  api: {
    retryRef: fn().mockName('api::retryRef'),
    on: fn().mockName('api::on'),
    off: fn().mockName('api::off'),
    once: fn().mockName('api::once'),
    emit: fn().mockName('api::emit'),
    getElements: fn(() => ({})).mockName('api::getElements'),
    getShortcutKeys: fn(() => ({})).mockName('api::getShortcutKeys'),
    resolveLeafEntry: fn().mockName('api::resolveLeafEntry'),
  },
} as any;

const meta = {
  component: Ref,
  title: 'Sidebar/Refs',
  excludeStories: /.*Data$/,
  parameters: {
    layout: 'fullscreen',
    chromatic: { ignoreSelectors: ['[role="dialog"] pre'] },
  },
  globals: { sb_theme: 'side-by-side' },
  decorators: [
    (storyFn) => (
      <ManagerContext.Provider value={managerContext}>
        <IconSymbols />
        {storyFn()}
      </ManagerContext.Provider>
    ),
    (storyFn) => <div style={{ padding: '0 20px', maxWidth: '230px' }}>{storyFn()}</div>,
  ],
} satisfies Meta<typeof Ref>;

export default meta;

const { menu } = standardHeaderData;
const filteredIndex = mockDataset.withRoot;
const storyId = '1-12-121';

export const simpleData = { menu, filteredIndex, storyId };
export const loadingData = { menu, filteredIndex: {} };

// @ts-expect-error (non strict)
const indexError: Error = (() => {
  try {
    const err = new Error('There was a severe problem');
    err.stack = dedent`
      at errorStory (/sb-preview/file.js:000:0001)
      at hookified (/sb-preview/file.js:000:0001)
      at defaultDecorateStory (/sb-preview/file.js:000:0001)
      at jsxDecorator (/assets/file.js:000:0001)
      at hookified (/sb-preview/file.js:000:0001)
      at decorateStory (/sb-preview/file.js:000:0001)
    `;
    throw err;
  } catch (e) {
    return e;
  }
})();

const refs: Record<string, RefType> = {
  optimized: {
    id: 'optimized',
    title: 'It is optimized',
    url: 'https://example.com',
    previewInitialized: false,
    type: 'lazy',
    // @ts-expect-error (invalid input)
    filteredIndex,
    allStatuses: {},
  },
  empty: {
    id: 'empty',
    title: 'It is empty because no stories were loaded',
    url: 'https://example.com',
    type: 'lazy',
    filteredIndex: {},
    previewInitialized: false,
    allStatuses: {},
  },
  startInjected_unknown: {
    id: 'startInjected_unknown',
    title: 'It started injected and is unknown',
    url: 'https://example.com',
    type: 'unknown',
    indexLoading: true,
    previewInitialized: false,
    allStatuses: {},
  },
  startInjected_loading: {
    id: 'startInjected_loading',
    title: 'It started injected and is loading',
    url: 'https://example.com',
    type: 'auto-inject',
    previewInitialized: false,
    allStatuses: {},
  },
  startInjected_ready: {
    id: 'startInjected_ready',
    title: 'It started injected and is ready',
    url: 'https://example.com',
    type: 'auto-inject',
    previewInitialized: true,
    // @ts-expect-error (invalid input)
    filteredIndex,
    allStatuses: {},
  },
  versions: {
    id: 'versions',
    title: 'It has versions',
    url: 'https://example.com',
    type: 'lazy',
    // @ts-expect-error (invalid input)
    filteredIndex,
    versions: { '1.0.0': 'https://example.com/v1', '2.0.0': 'https://example.com' },
    previewInitialized: true,
    allStatuses: {},
  },
  versionsMissingCurrent: {
    id: 'versions_missing_current',
    title: 'It has versions',
    url: 'https://example.com',
    type: 'lazy',
    // @ts-expect-error (invalid input)
    filteredIndex,
    versions: { '1.0.0': 'https://example.com/v1', '2.0.0': 'https://example.com/v2' },
    previewInitialized: true,
    allStatuses: {},
  },
  error: {
    id: 'error',
    title: 'This has problems',
    url: 'https://example.com',
    type: 'lazy',
    indexError,
    previewInitialized: true,
    allStatuses: {},
  },
  auth: {
    id: 'Authentication',
    title: 'This requires a login',
    url: 'https://example.com',
    type: 'lazy',
    loginUrl: 'https://example.com',
    previewInitialized: true,
    allStatuses: {},
  },
  long: {
    id: 'long',
    title: 'This storybook has a very very long name for some reason',
    url: 'https://example.com',
    // @ts-expect-error (invalid input)
    filteredIndex,
    type: 'lazy',
    versions: {
      '111.111.888-new': 'https://example.com/new',
      '111.111.888': 'https://example.com',
    },
    previewInitialized: true,
  },
  withSourceCode: {
    id: 'sourceCode',
    title: 'This has source code',
    url: 'https://example.com',
    sourceUrl: 'https://github.com/storybookjs/storybook',
    previewInitialized: false,
    type: 'lazy',
    // @ts-expect-error (invalid input)
    filteredIndex,
    allStatuses: {},
  },
};

export const Optimized = () => (
  <Ref {...refs.optimized} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const NoEntries = () => (
  <Ref {...refs.empty} hasEntries={false} isLoading={false} selectedStoryId="" />
);
export const IsEmpty = () => (
  <Ref {...refs.empty} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const StartInjectedUnknown = () => (
  <Ref {...refs.startInjected_unknown} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const StartInjectedLoading = () => (
  <Ref {...refs.startInjected_loading} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const StartInjectedReady = () => (
  <Ref {...refs.startInjected_ready} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const Versions = () => (
  <Ref {...refs.versions} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const VersionsMissingCurrent = () => (
  <Ref {...refs.versionsMissingCurrent} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const Errored = () => (
  <Ref {...refs.error} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const RetryWithKeyboard: StoryObj = {
  render: function RetryWithKeyboard() {
    const [attempt, setAttempt] = React.useState(0);
    const [loading, setLoading] = React.useState(false);
    const retryRef = async () => {
      setLoading(true);
      await managerContext.api.retryRef();
      setAttempt((value) => value + 1);
      setLoading(false);
    };
    return (
      <ManagerContext.Provider
        value={{ ...managerContext, api: { ...managerContext.api, retryRef } }}
      >
        <Ref
          {...refs.optimized}
          indexLoading={loading}
          indexError={attempt < 2 ? indexError : undefined}
          hasEntries
          isLoading
          selectedStoryId=""
        />
      </ManagerContext.Provider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const retry = canvas.getByRole('button', { name: 'Retry It is optimized' });
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    managerContext.api.retryRef.mockReturnValueOnce(pending);
    const collapse = canvas.getByRole('button', { name: 'Hide It is optimized stories' });
    const onCollapseFocus = fn();
    collapse.addEventListener('focus', onCollapseFocus);
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await expect(retry).toHaveFocus();
    finish();
    await canvas.findByText(/Refresh failed/);
    await expect(retry).toHaveFocus();
    await expect(onCollapseFocus).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Hide It is optimized stories' })).toHaveFocus()
    );
    await expect(canvasElement.querySelector('[data-item-id]')).toBeInTheDocument();
  },
};

export const StaleFilteredEmpty: StoryObj = {
  render: () => (
    <ManagerContext.Provider
      value={{
        ...managerContext,
        state: { ...managerContext.state, includedTagFilters: ['example'] },
      }}
    >
      <Ref
        {...refs.optimized}
        index={refs.optimized.filteredIndex}
        filteredIndex={{}}
        indexError={indexError}
        hasEntries={false}
        isLoading={false}
        selectedStoryId=""
      />
    </ManagerContext.Provider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Refresh failed');
    await expect(canvas.getByText('No stories found')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Clear filters' })).toBeVisible();
  },
};

export const Stale: StoryObj = {
  render: () => (
    <Ref
      {...refs.optimized}
      indexError={indexError}
      hasEntries
      isLoading={false}
      selectedStoryId=""
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Showing stale stories');
    await userEvent.click(canvas.getByRole('button', { name: 'Retry It is optimized' }));
    await expect(managerContext.api.retryRef).toHaveBeenCalledWith('optimized');
  },
};
export const ErroredMobile = () => (
  <Ref {...refs.error} hasEntries={true} isLoading={false} selectedStoryId="" />
);
ErroredMobile.globals = { sb_theme: 'stacked', viewport: { value: 'mobile1' } };
export const ErroredWithErrorOpen: StoryObj = {
  render: () => Errored(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByText('View error');
    await userEvent.click(button);
  },
};
export const ErroredMobileWithErrorOpen: StoryObj = {
  render: () => ErroredMobile(),
  globals: { sb_theme: 'stacked', viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByText('View error');
    await userEvent.click(button);
    const popover = await screen.findByLabelText('Error details');
    const { left, right } = popover.getBoundingClientRect();
    await expect(left).toBeGreaterThanOrEqual(0);
    await expect(right).toBeLessThanOrEqual(window.innerWidth);
  },
};
export const ErroredWithIndicatorOpen: StoryObj = {
  render: () => Errored(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Extra actions' });
    await userEvent.click(button);
  },
};
export const ErroredMobileWithIndicatorOpen: StoryObj = {
  render: () => ErroredMobile(),
  globals: { sb_theme: 'stacked', viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole('button', { name: 'Extra actions' });
    await userEvent.click(button);
  },
};
export const Auth = () => (
  <Ref {...refs.auth} hasEntries={true} isLoading={false} selectedStoryId="" />
);
export const Long = () => (
  <Ref {...refs.long} hasEntries={true} isLoading={false} selectedStoryId="" />
);

export const WithSourceCode = () => (
  <Ref {...refs.withSourceCode} hasEntries={true} isLoading={false} selectedStoryId="" />
);

export const UpdatedLoginUrl: StoryObj = {
  globals: { sb_theme: 'light' },
  render: function UpdateLogin() {
    const [loginUrl, setLoginUrl] = React.useState('https://example.com/old');
    return (
      <>
        <button onClick={() => setLoginUrl('https://example.com/new')}>Update sign-in link</button>
        <Ref
          {...refs.auth}
          loginUrl={loginUrl}
          hasEntries={false}
          isLoading={false}
          selectedStoryId=""
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = spyOn(window, 'open').mockReturnValue({ closed: true } as Window);
    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Update sign-in link' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));
      await expect(open.mock.calls[0]?.[0]).toBe('https://example.com/new');
    } finally {
      open.mockRestore();
    }
  },
};

export const LoginInProgress: StoryObj = {
  ...UpdatedLoginUrl,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = { closed: false };
    const open = spyOn(window, 'open').mockReturnValue(popup as Window);
    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Update sign-in link' }));
      popup.closed = true;
      await expect(
        await canvas.findByRole('button', { name: 'Refresh now' }, { timeout: 3000 })
      ).toBeVisible();
      await expect(canvas.getByText('https://example.com/old')).toBeVisible();
    } finally {
      popup.closed = true;
      open.mockRestore();
    }
  },
};
