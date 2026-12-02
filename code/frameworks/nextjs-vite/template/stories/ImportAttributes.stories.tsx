import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { ImportAttributes } from './ImportAttributes';

const meta = {
  component: ImportAttributes,
} satisfies Meta<typeof ImportAttributes>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('JSON imported with attributes')).toBeInTheDocument();
  },
};
