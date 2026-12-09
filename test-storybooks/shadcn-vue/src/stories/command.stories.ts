import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Calculator, Calendar, CreditCard, Settings, Smile, User } from '@lucide/vue';
import { useMagicKeys, whenever } from '@vueuse/core';
import { ref } from 'vue';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';

/** Fast, composable, unstyled command menu for Vue. */
const meta = {
  title: 'Components/Command',
  component: Command,
} satisfies Meta<typeof Command>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Calculator,
      Calendar,
      CreditCard,
      Settings,
      Smile,
      User,
      Command,
      CommandEmpty,
      CommandGroup,
      CommandInput,
      CommandItem,
      CommandList,
      CommandSeparator,
      CommandShortcut,
    },
    setup() {
      const open = ref(false);

      const { meta_j } = useMagicKeys();

      whenever(meta_j!, () => {
        open.value = true;
      });

      return {};
    },
    template: `
      <Command class="rounded-lg border shadow-md md:min-w-[450px]">
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Suggestions">
            <CommandItem value="calendar">
              <Calendar />
              <span>Calendar</span>
            </CommandItem>
            <CommandItem value="emoji">
              <Smile />
              <span>Search Emoji</span>
            </CommandItem>
            <CommandItem disabled value="calculator">
              <Calculator />
              <span>Calculator</span>
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Settings">
            <CommandItem value="profile">
              <User />
              <span>Profile</span>
              <CommandShortcut>⌘P</CommandShortcut>
            </CommandItem>
            <CommandItem value="billing">
              <CreditCard />
              <span>Billing</span>
              <CommandShortcut>⌘B</CommandShortcut>
            </CommandItem>
            <CommandItem value="settings">
              <Settings />
              <span>Settings</span>
              <CommandShortcut>⌘S</CommandShortcut>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>`,
  }),
};
