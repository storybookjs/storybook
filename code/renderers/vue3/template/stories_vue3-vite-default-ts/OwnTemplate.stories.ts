import type { Meta, StoryObj } from '@storybook/vue3';

import { ref } from 'vue';

import BaseLayout from './BaseLayout.vue';
import StatusBadge from './StatusBadge.vue';

/** A story that writes its template itself and takes no args: its code is what to play with. */
const meta = {
  component: BaseLayout,
  tags: ['autodocs'],
} satisfies Meta<typeof BaseLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithSetup: Story = {
  render: () => ({
    components: { BaseLayout },
    setup() {
      const count = ref(0);
      return { count };
    },
    template: `
      <BaseLayout>
        <template #header>A story with state</template>
        <button type="button" @click="count++">Clicked {{ count }} times</button>
      </BaseLayout>`,
  }),
};

export const WithSubcomponents: Story = {
  render: () => ({
    components: { BaseLayout, StatusBadge },
    setup() {
      const dismissed = ref(0);
      return { dismissed };
    },
    template: `
      <BaseLayout>
        <template #header>Dismissed {{ dismissed }} times</template>
        <status-badge label="New" tone="info" />
        <StatusBadge label="Inbox" :count="3" dismissible @dismiss="dismissed++" />
      </BaseLayout>`,
  }),
};
