import React, { useReducer, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect } from 'storybook/test';

import { DocsSluggerContext, createDocsSlugger } from './DocsSluggerContext.ts';
import { Heading } from './Heading.tsx';
import { Subheading } from './Subheading.tsx';

const meta = {
  component: Heading,
  parameters: { layout: 'fullscreen', docsStyles: true },
  decorators: [
    (Story) => {
      const [slugger] = useState(createDocsSlugger);
      return (
        <DocsSluggerContext.Provider value={slugger}>
          <Story />
        </DocsSluggerContext.Provider>
      );
    },
  ],
} satisfies Meta<typeof Heading>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DuplicateHeadings: Story = {
  render: () => (
    <>
      <Heading>Button</Heading>
      <Heading>Button</Heading>
      <Subheading>Button</Subheading>
    </>
  ),
  play: async ({ canvas }) => {
    const ids = canvas.getAllByRole('heading').map((heading) => heading.id);
    await expect(ids).toEqual(['button', 'button-1', 'button-2']);
  },
};

export const KeepsAnchorsOnReRender: Story = {
  render: () => {
    const [renders, reRender] = useReducer((count: number) => count + 1, 1);
    return (
      <>
        <Heading>Button</Heading>
        <Subheading>Usage</Subheading>
        <button type="button" onClick={reRender}>
          Rendered {renders}
        </button>
      </>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Rendered 1' }));
    await canvas.findByRole('button', { name: 'Rendered 2' });

    const ids = canvas.getAllByRole('heading').map((heading) => heading.id);
    await expect(ids).toEqual(['button', 'usage']);
  },
};
