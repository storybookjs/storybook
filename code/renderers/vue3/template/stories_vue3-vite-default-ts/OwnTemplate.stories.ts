import type { Meta, StoryObj } from '@storybook/vue3';

import { ref } from 'vue';

import BaseLayout from './BaseLayout.vue';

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
