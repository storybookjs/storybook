import React from 'react';

import { Channel, type Listener } from 'storybook/internal/channels';
import type { TestProviderStateByProviderId } from 'storybook/internal/types';
import {
  type Addon_Collection,
  type Addon_TestProviderType,
  Addon_TypesEnum,
} from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fireEvent, fn, waitFor } from 'storybook/test';
import { styled } from 'storybook/theming/emotion';

import { internal_fullTestProviderStore } from '../../manager-stores.mock.ts';
import { TestingWidget } from './TestingWidget.tsx';

const Wrapper = styled.div(({ theme }) => ({
  maxWidth: 250,
  '--card-box-shadow': `0 1px 2px 0 rgba(0, 0, 0, 0.05), 0px -5px 20px 10px ${theme.background.app}`,
}));

const TestProvider = styled.div({
  padding: 8,
  fontSize: 12,
});

const registeredTestProviders: Addon_Collection<Addon_TestProviderType> = {
  'component-tests': {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'component-tests',
    render: () => <TestProvider>Component tests</TestProvider>,
  },
  'visual-tests': {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'visual-tests',
    render: () => <TestProvider>Visual tests</TestProvider>,
  },
  linting: {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'linting',
    render: () => <TestProvider>Linting</TestProvider>,
  },
};

const testProviderStates: TestProviderStateByProviderId = {
  'component-tests': 'test-provider-state:pending',
  'visual-tests': 'test-provider-state:pending',
  linting: 'test-provider-state:pending',
};

const channel = new Channel({});
const managerContext: any = {
  api: {
    on: (eventName: string, listener: Listener) => {
      return channel.on(eventName, listener);
    },
    off: (eventName: string, listener: Listener) => channel.off(eventName, listener),
    runTestProvider: fn().mockName('api::runTestProvider'),
    cancelTestProvider: fn().mockName('api::cancelTestProvider'),
    updateTestProviderState: fn().mockName('api::updateTestProviderState'),
  },
};

const meta = {
  component: TestingWidget,
  title: 'Sidebar/TestingWidget',
  args: {
    registeredTestProviders,
    testProviderStates,
    hasStatuses: false,
    clearStatuses: fn(),
    onRunAll: fn(),
    errorCount: 0,
    errorsActive: false,
    setErrorsActive: fn(),
    warningCount: 0,
    warningsActive: false,
    setWarningsActive: fn(),
    successCount: 0,
  },
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={managerContext}>
        <Wrapper>
          <StoryFn />
        </Wrapper>
      </ManagerContext.Provider>
    ),
  ],
} satisfies Meta<typeof TestingWidget>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Expanded: Story = {
  play: async ({ canvas }) => {
    const button = await canvas.findByRole('button', { name: /Expand/ });
    await fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 500));
  },
};

export const Statuses: Story = {
  args: {
    hasStatuses: true,
    errorCount: 14,
    warningCount: 42,
  },
  play: Expanded.play,
};

export const PassingStatuses: Story = {
  args: {
    hasStatuses: true,
  },
  play: Expanded.play,
};

export const ErrorsActive: Story = {
  args: {
    ...Statuses.args,
    errorsActive: true,
  },
  play: Expanded.play,
};

export const WarningsActive: Story = {
  args: {
    ...Statuses.args,
    warningsActive: true,
  },
  play: Expanded.play,
};

export const BothActive: Story = {
  args: {
    ...Statuses.args,
    errorsActive: true,
    warningsActive: true,
  },
  play: Expanded.play,
};

export const CollapsedStatuses: Story = {
  args: Statuses.args,
};

export const Running: Story = {
  args: {
    testProviderStates: {
      ...testProviderStates,
      'component-tests': 'test-provider-state:running',
    },
  },
  play: Expanded.play,
};

export const RunningWithErrors: Story = {
  args: {
    ...Statuses.args,
    ...Running.args,
  },
  play: Expanded.play,
};

export const CollapsedRunning: Story = {
  args: Running.args,
};

export const CollapsedRunningWithErrors: Story = {
  args: {
    ...RunningWithErrors.args,
  },
};

export const Crashed: Story = {
  args: {
    testProviderStates: {
      ...testProviderStates,
      'component-tests': 'test-provider-state:crashed',
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const collapse = () => canvasElement.querySelector('[data-testid="collapse"]');
    await waitFor(() => expect(collapse()).not.toHaveAttribute('inert'));
    const button = await canvas.findByRole('button', { name: /Collapse testing module/ });
    await fireEvent.click(button);
    await waitFor(() => expect(collapse()).toHaveAttribute('inert'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    await expect(collapse()).toHaveAttribute('inert');
  },
};

export const SettingsUpdated: Story = {
  play: async (playContext) => {
    await Expanded.play!(playContext);
    const testingModule = document.getElementById('storybook-testing-module');
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('false'));
    internal_fullTestProviderStore.settingsChanged();
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('true'));
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('false'));
  },
};

function TransitionTestingWidget({
  nextTestProviderStates,
  delayMs = 100,
  ...props
}: React.ComponentProps<typeof TestingWidget> & {
  nextTestProviderStates: TestProviderStateByProviderId;
  delayMs?: number;
}) {
  const [states, setStates] = React.useState(props.testProviderStates);
  React.useEffect(() => {
    const timer = setTimeout(() => setStates(nextTestProviderStates), delayMs);
    return () => clearTimeout(timer);
  }, [nextTestProviderStates, delayMs]);
  return <TestingWidget {...props} testProviderStates={states} />;
}

const runningStates: TestProviderStateByProviderId = {
  ...testProviderStates,
  'component-tests': 'test-provider-state:running',
};

const succeededStates: TestProviderStateByProviderId = {
  ...testProviderStates,
  'component-tests': 'test-provider-state:succeeded',
};

export const CollapsedRunPassed: Story = {
  args: {
    testProviderStates: runningStates,
  },
  render: (args) => <TransitionTestingWidget {...args} nextTestProviderStates={succeededStates} />,
  play: async () => {
    const testingModule = document.getElementById('storybook-testing-module');
    expect(testingModule).toBeTruthy();
    const cardOutline = testingModule!.parentElement!;
    await waitFor(() => expect(testingModule!.dataset.passed).toBe('true'), { timeout: 1500 });
    await waitFor(
      () => expect(getComputedStyle(cardOutline).boxShadow).toContain('rgb(102, 191, 60)'),
      { timeout: 2500 }
    );
    await waitFor(() => expect(testingModule!.dataset.passed).toBe('false'), { timeout: 6000 });
    await waitFor(
      () => expect(getComputedStyle(cardOutline).boxShadow).not.toContain('rgb(102, 191, 60)'),
      { timeout: 2500 }
    );
  },
};

export const CollapsedRunWithWarnings: Story = {
  args: {
    testProviderStates: runningStates,
    hasStatuses: true,
    warningCount: 2,
  },
  render: (args) => <TransitionTestingWidget {...args} nextTestProviderStates={succeededStates} />,
  play: async ({ canvas }) => {
    const testingModule = document.getElementById('storybook-testing-module');
    const cardOutline = testingModule!.parentElement!;
    await canvas.findByRole('button', { name: 'Run tests' });
    expect(testingModule!.dataset.passed).toBe('false');
    expect(getComputedStyle(cardOutline).boxShadow).not.toContain('rgb(102, 191, 60)');
  },
};

export const CollapsedRunWithErrors: Story = {
  args: {
    testProviderStates: runningStates,
    hasStatuses: true,
    errorCount: 1,
  },
  render: (args) => <TransitionTestingWidget {...args} nextTestProviderStates={succeededStates} />,
  play: async ({ canvas }) => {
    const testingModule = document.getElementById('storybook-testing-module');
    const cardOutline = testingModule!.parentElement!;
    await canvas.findByRole('button', { name: 'Run tests' });
    expect(testingModule!.dataset.passed).toBe('false');
    expect(getComputedStyle(cardOutline).boxShadow).not.toContain('rgb(102, 191, 60)');
  },
};

export const CollapsedRunCancelled: Story = {
  args: {
    testProviderStates: runningStates,
    hasStatuses: true,
    successCount: 1,
  },
  render: (args) => (
    <TransitionTestingWidget {...args} nextTestProviderStates={testProviderStates} />
  ),
  play: async ({ canvas }) => {
    const testingModule = document.getElementById('storybook-testing-module');
    const cardOutline = testingModule!.parentElement!;
    await canvas.findByRole('button', { name: 'Run tests' });
    expect(testingModule!.dataset.passed).toBe('false');
    expect(getComputedStyle(cardOutline).boxShadow).not.toContain('rgb(102, 191, 60)');
  },
};

export const CollapsedRunCleared: Story = {
  args: {
    testProviderStates: runningStates,
    hasStatuses: true,
  },
  render: (args) => <TransitionTestingWidget {...args} nextTestProviderStates={succeededStates} />,
  play: async ({ canvas }) => {
    const testingModule = document.getElementById('storybook-testing-module');
    await waitFor(() => expect(testingModule!.dataset.passed).toBe('true'), { timeout: 1500 });
    const clearButton = await canvas.findByRole('button', { name: /Clear all statuses/i });
    await fireEvent.click(clearButton);
    await waitFor(() => expect(testingModule!.dataset.passed).toBe('false'));
  },
};

export const NoTestProvider: Story = {
  args: {
    registeredTestProviders: {},
  },
};

export const NoTestProviderWithStatuses: Story = {
  args: {
    ...Statuses.args,
    registeredTestProviders: {},
  },
};
