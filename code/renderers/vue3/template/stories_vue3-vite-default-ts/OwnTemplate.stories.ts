import type { Meta, StoryObj } from '@storybook/vue3';

import { ref } from 'vue';

import BaseLayout from './BaseLayout.vue';

/** Stories that write their template themselves and take no args: their code is what to play with. */
const meta = {
  component: BaseLayout,
  tags: ['autodocs'],
} satisfies Meta<typeof BaseLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Static: Story = {
  render: () => ({
    components: { BaseLayout },
    template: `
      <BaseLayout>
        <template #header>A story without args</template>
        <p>Its template is all there is to it.</p>
      </BaseLayout>`,
  }),
};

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
