import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { getLocalTimeZone, today } from '@internationalized/date';
import type { DateRange } from 'reka-ui';
import { ref } from 'vue';
import { RangeCalendar } from '@/components/ui/range-calendar';

/** Presents a calendar view tailored for selecting date ranges. */
const meta = {
  title: 'Components/Range Calendar',
  component: RangeCalendar,
} satisfies Meta<typeof RangeCalendar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { RangeCalendar },
    setup() {
      const start = today(getLocalTimeZone());
      const end = start.add({ days: 7 });

      const dateRange = ref({
        start,
        end,
      }) as Ref<DateRange>;

      return { dateRange };
    },
    template: `
      <RangeCalendar
        v-model="dateRange"
        class="rounded-md border shadow-sm"
        :number-of-months="2"
        disable-days-outside-current-view
      />`,
  }),
};
