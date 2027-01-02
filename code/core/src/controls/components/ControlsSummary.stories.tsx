import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fn, waitFor } from 'storybook/test';

import { ControlsSummary } from './ControlsSummary.tsx';

const text = (name: string) => ({ name, control: { type: 'text' } });

// A function, because Storybook merges objects in the parameters of a story with those of the file.
const createStory =
  (argTypes: Record<string, unknown>, args: Record<string, unknown> = {}, prepared = true) =>
  () => ({
    type: 'story',
    id: 'button--primary',
    prepared,
    args,
    initialArgs: args,
    argTypes,
  });

const api = {
  getCurrentParameter: fn(() => ({})).mockName('api::getCurrentParameter'),
  getGlobals: fn(() => ({})).mockName('api::getGlobals'),
  getStoryGlobals: fn(() => ({})).mockName('api::getStoryGlobals'),
  getUserGlobals: fn(() => ({})).mockName('api::getUserGlobals'),
  updateGlobals: fn().mockName('api::updateGlobals'),
  updateStoryArgs: fn().mockName('api::updateStoryArgs'),
  resetStoryArgs: fn().mockName('api::resetStoryArgs'),
  on: fn().mockName('api::on'),
  off: fn().mockName('api::off'),
  emit: fn().mockName('api::emit'),
};

const meta = {
  component: ControlsSummary,
  args: { openPanel: fn() },
  parameters: {
    getStory: createStory(
      { id: text('id'), title: text('title'), label: text('label'), size: text('size') },
      { label: 'Submit' }
    ),
    previewInitialized: true,
  },
  decorators: [
    (Story, { parameters: { getStory, previewInitialized } }) => (
      <ManagerContext.Provider
        value={
          {
            state: { path: '/story/button--primary', previewInitialized, refs: {} },
            api: { ...api, getCurrentStoryData: getStory },
          } as any
        }
      >
        <Story />
      </ManagerContext.Provider>
    ),
  ],
} satisfies Meta<typeof ControlsSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstControls: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const fields = await canvas.findAllByRole('textbox');
    await expect(fields).toHaveLength(1);
    await expect(fields[0]).toHaveValue('Submit');
    await expect(canvas.getByText('id')).toBeVisible();
    await expect(canvas.getByText('title')).toBeVisible();
    await expect(canvas.queryByText('size')).not.toBeInTheDocument();

    await userEvent.type(fields[0], '!');
    await waitFor(() =>
      expect(api.updateStoryArgs).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'button--primary' }),
        { label: 'Submit!' }
      )
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Reset controls' }));
    await expect(api.resetStoryArgs).toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'View all 4 controls' }));
    await expect(args.openPanel).toHaveBeenCalledOnce();
  },
};

export const OneControl: Story = {
  parameters: { getStory: createStory({ label: text('label') }, { label: 'Submit' }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'View control' })).toBeVisible();
  },
};

export const WithoutControls: Story = {
  parameters: { getStory: createStory({ onClick: { name: 'onClick' } }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('This story has no controls')).toBeVisible();
  },
};

export const Loading: Story = {
  parameters: { getStory: createStory({}, {}, false), previewInitialized: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Loading controls…')).toBeVisible();
  },
};
