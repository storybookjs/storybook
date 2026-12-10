import type { Meta, StoryObj } from '@storybook/vue3';

import CvaVariants from './CvaVariants.vue';

const meta = {
  title: 'VueFixtures/CvaVariants',
  component: CvaVariants,
} satisfies Meta<typeof CvaVariants>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PropsAsWritten: Story = {
  args: { variant: 'outline', size: 'lg', inset: true, class: 'shadow' },
};
