import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { DateFormatter, type DateValue, getLocalTimeZone, today } from '@internationalized/date';
import { CalendarIcon } from '@lucide/vue';
import { cn } from 'cn';
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** A date picker component with range and presets. */
const meta = {
  title: 'Components/Date Picker',
  component: Calendar,
} satisfies Meta<typeof Calendar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { CalendarIcon, Button, Calendar, Popover, PopoverContent, PopoverTrigger },
    setup() {
      const defaultPlaceholder = today(getLocalTimeZone());
      const date = ref() as Ref<DateValue>;

      const df = new DateFormatter('en-US', {
        dateStyle: 'long',
      });

      return { defaultPlaceholder, date, df, getLocalTimeZone, cn };
    },
    template: `
      <Popover v-slot="{ close }">
        <PopoverTrigger as-child>
          <Button
            variant="outline"
            :class="cn('w-[240px] justify-start text-left font-normal', !date && 'text-muted-foreground')"
          >
            <CalendarIcon />
            {{ date ? df.format(date.toDate(getLocalTimeZone())) : "Pick a date" }}
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-auto p-0" align="start">
          <Calendar
            v-model="date"
            :default-placeholder="defaultPlaceholder"
            layout="month-and-year"
            initial-focus
            @update:model-value="close"
          />
        </PopoverContent>
      </Popover>`,
  }),
};
