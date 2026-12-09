import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { CheckIcon, ChevronDownIcon, ChevronsUpDownIcon, PlusCircleIcon } from '@lucide/vue'
import { cn } from 'cn'
import { computed, ref } from 'vue'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxViewport,
} from '@/components/ui/combobox'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/**
 * Autocomplete input and command palette with a list of suggestions.
 *
 * A combobox can be built in two ways:
 *
 * - Using the `Combobox` components, built on top of the [Reka UI Combobox](https://reka-ui.com/docs/components/combobox).
 * - Composing the `Popover` and the `Command` components as a listbox.
 */
const meta = {
  title: 'Components/Combobox',
  component: Combobox,
} satisfies Meta<typeof Combobox>

export default meta

type Story = StoryObj<typeof meta>

export const Demo: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ChevronsUpDownIcon,
      Button,
      Combobox,
      ComboboxAnchor,
      ComboboxEmpty,
      ComboboxGroup,
      ComboboxInput,
      ComboboxItem,
      ComboboxItemIndicator,
      ComboboxList,
      ComboboxTrigger,
    },
    setup() {
      const frameworks = [
        {
          value: 'next.js',
          label: 'Next.js',
        },
        {
          value: 'sveltekit',
          label: 'SvelteKit',
        },
        {
          value: 'nuxt.js',
          label: 'Nuxt.js',
        },
        {
          value: 'remix',
          label: 'Remix',
        },
        {
          value: 'astro',
          label: 'Astro',
        },
      ]

      const selectedFramework = ref<(typeof frameworks)[number]>()

      return { selectedFramework }
    },
    template: `
      <Combobox v-model="selectedFramework" by="label">
        <ComboboxAnchor as-child>
          <ComboboxTrigger as-child>
            <Button
              variant="outline"
              class="w-[200px] justify-between"
            >
              {{ selectedFramework?.label ?? 'Select framework...' }}
              <ChevronsUpDownIcon class="opacity-50" />
            </Button>
          </ComboboxTrigger>
        </ComboboxAnchor>

        <ComboboxList>
          <ComboboxInput placeholder="Search framework..." />
          <ComboboxEmpty>No framework found.</ComboboxEmpty>
          <ComboboxGroup>
            <ComboboxItem
              :value="{ value: 'next.js', label: 'Next.js' }"
            >
              Next.js
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'sveltekit', label: 'SvelteKit' }"
            >
              SvelteKit
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'nuxt.js', label: 'Nuxt.js' }"
            >
              Nuxt.js
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'remix', label: 'Remix' }"
            >
              Remix
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'astro', label: 'Astro' }"
            >
              Astro
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
          </ComboboxGroup>
        </ComboboxList>
      </Combobox>`,
  }),
}

/**
 * A combobox with custom item rendering and an action item.
 */
export const User: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ChevronsUpDownIcon,
      PlusCircleIcon,
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      Combobox,
      ComboboxAnchor,
      ComboboxEmpty,
      ComboboxGroup,
      ComboboxInput,
      ComboboxItem,
      ComboboxItemIndicator,
      ComboboxList,
      ComboboxSeparator,
      ComboboxTrigger,
    },
    setup() {
      const users = [
        {
          id: '1',
          username: 'shadcn',
        },
        {
          id: '2',
          username: 'leerob',
        },
        {
          id: '3',
          username: 'evilrabbit',
        },
      ]

      const selectedUser = ref<(typeof users)[number]>()

      return { selectedUser }
    },
    template: `
      <Combobox v-model="selectedUser" by="username">
        <ComboboxAnchor as-child>
          <ComboboxTrigger as-child>
            <Button
              variant="outline"
              class="w-[200px] justify-between"
            >
              <template v-if="selectedUser">
                <div class="flex items-center gap-2">
                  <Avatar class="size-5">
                    <AvatarImage :src="\`https://github.com/\${selectedUser.username}.png\`" />
                    <AvatarFallback>{{ selectedUser.username[0] }}</AvatarFallback>
                  </Avatar>
                  {{ selectedUser.username }}
                </div>
              </template>
              <template v-else>
                Select user...
              </template>
              <ChevronsUpDownIcon class="opacity-50" />
            </Button>
          </ComboboxTrigger>
        </ComboboxAnchor>

        <ComboboxList>
          <ComboboxInput placeholder="Search user..." />
          <ComboboxEmpty>No user found.</ComboboxEmpty>
          <ComboboxGroup>
            <ComboboxItem
              :value="{ id: '1', username: 'shadcn' }"
            >
              <Avatar class="size-5">
                <AvatarImage src="https://github.com/shadcn.png" />
                <AvatarFallback>s</AvatarFallback>
              </Avatar>
              shadcn
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ id: '2', username: 'leerob' }"
            >
              <Avatar class="size-5">
                <AvatarImage src="https://github.com/leerob.png" />
                <AvatarFallback>l</AvatarFallback>
              </Avatar>
              leerob
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
            <ComboboxItem
              :value="{ id: '3', username: 'evilrabbit' }"
            >
              <Avatar class="size-5">
                <AvatarImage src="https://github.com/evilrabbit.png" />
                <AvatarFallback>e</AvatarFallback>
              </Avatar>
              evilrabbit
              <ComboboxItemIndicator>
                <CheckIcon />
              </ComboboxItemIndicator>
            </ComboboxItem>
          </ComboboxGroup>
          <ComboboxSeparator />
          <ComboboxGroup>
            <ComboboxItem :value="null">
              <PlusCircleIcon />
              Create user
            </ComboboxItem>
          </ComboboxGroup>
        </ComboboxList>
      </Combobox>`,
  }),
}

/**
 * A combobox with grouped items and a scrollable viewport.
 */
export const Timezone: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ChevronDownIcon,
      PlusCircleIcon,
      Button,
      Combobox,
      ComboboxAnchor,
      ComboboxEmpty,
      ComboboxGroup,
      ComboboxInput,
      ComboboxItem,
      ComboboxItemIndicator,
      ComboboxList,
      ComboboxSeparator,
      ComboboxTrigger,
      ComboboxViewport,
    },
    setup() {
      const timezones = [
        {
          label: 'Americas',
          timezones: [
            { value: 'America/New_York', label: '(GMT-5) New York' },
            { value: 'America/Los_Angeles', label: '(GMT-8) Los Angeles' },
            { value: 'America/Chicago', label: '(GMT-6) Chicago' },
            { value: 'America/Toronto', label: '(GMT-5) Toronto' },
            { value: 'America/Vancouver', label: '(GMT-8) Vancouver' },
            { value: 'America/Sao_Paulo', label: '(GMT-3) São Paulo' },
          ],
        },
        {
          label: 'Europe',
          timezones: [
            { value: 'Europe/London', label: '(GMT+0) London' },
            { value: 'Europe/Paris', label: '(GMT+1) Paris' },
            { value: 'Europe/Berlin', label: '(GMT+1) Berlin' },
            { value: 'Europe/Rome', label: '(GMT+1) Rome' },
            { value: 'Europe/Madrid', label: '(GMT+1) Madrid' },
            { value: 'Europe/Amsterdam', label: '(GMT+1) Amsterdam' },
          ],
        },
        {
          label: 'Asia/Pacific',
          timezones: [
            { value: 'Asia/Tokyo', label: '(GMT+9) Tokyo' },
            { value: 'Asia/Shanghai', label: '(GMT+8) Shanghai' },
            { value: 'Asia/Singapore', label: '(GMT+8) Singapore' },
            { value: 'Asia/Dubai', label: '(GMT+4) Dubai' },
            { value: 'Australia/Sydney', label: '(GMT+11) Sydney' },
            { value: 'Asia/Seoul', label: '(GMT+9) Seoul' },
          ],
        },
      ]

      const selectedTimezone = ref<(typeof timezones)[number]['timezones'][number]>(
        timezones[0].timezones[0]
      )

      const selectedGroup = computed(() =>
        timezones.find((group) =>
          group.timezones.find((tz) => tz.value === selectedTimezone.value?.value)
        )
      )

      return { selectedTimezone, selectedGroup }
    },
    template: `
      <Combobox v-model="selectedTimezone" by="label">
        <ComboboxAnchor as-child>
          <ComboboxTrigger as-child>
            <Button
              variant="outline"
              class="h-12 w-[200px] justify-between px-2.5"
            >
              <template v-if="selectedTimezone">
                <div class="flex flex-col items-start gap-0.5">
                  <span class="text-muted-foreground text-xs font-normal">
                    {{ selectedGroup?.label }}
                  </span>
                  <span>{{ selectedTimezone.label }}</span>
                </div>
              </template>
              <template v-else>
                Select timezone
              </template>
              <ChevronDownIcon class="text-muted-foreground" />
            </Button>
          </ComboboxTrigger>
        </ComboboxAnchor>

        <ComboboxList class="w-72" align="start">
          <ComboboxInput placeholder="Search timezone..." />
          <ComboboxViewport class="max-h-[260px]">
            <ComboboxEmpty>No timezone found.</ComboboxEmpty>
            <ComboboxGroup
              heading="Americas"
            >
              <ComboboxItem
                :value="{ value: 'America/New_York', label: '(GMT-5) New York' }"
              >
                (GMT-5) New York
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'America/Los_Angeles', label: '(GMT-8) Los Angeles' }"
              >
                (GMT-8) Los Angeles
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'America/Chicago', label: '(GMT-6) Chicago' }"
              >
                (GMT-6) Chicago
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'America/Toronto', label: '(GMT-5) Toronto' }"
              >
                (GMT-5) Toronto
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'America/Vancouver', label: '(GMT-8) Vancouver' }"
              >
                (GMT-8) Vancouver
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'America/Sao_Paulo', label: '(GMT-3) São Paulo' }"
              >
                (GMT-3) São Paulo
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
            </ComboboxGroup>
            <ComboboxGroup
              heading="Europe"
            >
              <ComboboxItem
                :value="{ value: 'Europe/London', label: '(GMT+0) London' }"
              >
                (GMT+0) London
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Europe/Paris', label: '(GMT+1) Paris' }"
              >
                (GMT+1) Paris
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Europe/Berlin', label: '(GMT+1) Berlin' }"
              >
                (GMT+1) Berlin
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Europe/Rome', label: '(GMT+1) Rome' }"
              >
                (GMT+1) Rome
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Europe/Madrid', label: '(GMT+1) Madrid' }"
              >
                (GMT+1) Madrid
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Europe/Amsterdam', label: '(GMT+1) Amsterdam' }"
              >
                (GMT+1) Amsterdam
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
            </ComboboxGroup>
            <ComboboxGroup
              heading="Asia/Pacific"
            >
              <ComboboxItem
                :value="{ value: 'Asia/Tokyo', label: '(GMT+9) Tokyo' }"
              >
                (GMT+9) Tokyo
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Asia/Shanghai', label: '(GMT+8) Shanghai' }"
              >
                (GMT+8) Shanghai
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Asia/Singapore', label: '(GMT+8) Singapore' }"
              >
                (GMT+8) Singapore
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Asia/Dubai', label: '(GMT+4) Dubai' }"
              >
                (GMT+4) Dubai
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Australia/Sydney', label: '(GMT+11) Sydney' }"
              >
                (GMT+11) Sydney
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
              <ComboboxItem
                :value="{ value: 'Asia/Seoul', label: '(GMT+9) Seoul' }"
              >
                (GMT+9) Seoul
                <ComboboxItemIndicator>
                  <CheckIcon />
                </ComboboxItemIndicator>
              </ComboboxItem>
            </ComboboxGroup>
          </ComboboxViewport>
          <ComboboxSeparator />
          <ComboboxGroup class="bg-popover">
            <ComboboxItem :value="null">
              <PlusCircleIcon />
              Create timezone
            </ComboboxItem>
          </ComboboxGroup>
        </ComboboxList>
      </Combobox>`,
  }),
}

/**
 * A combobox with multiple selection.
 */
export const Multiple: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ChevronsUpDownIcon,
      Button,
      Combobox,
      ComboboxAnchor,
      ComboboxEmpty,
      ComboboxGroup,
      ComboboxInput,
      ComboboxItem,
      ComboboxList,
      ComboboxTrigger,
    },
    setup() {
      const frameworks = [
        {
          value: 'next.js',
          label: 'Next.js',
        },
        {
          value: 'sveltekit',
          label: 'SvelteKit',
        },
        {
          value: 'nuxt.js',
          label: 'Nuxt.js',
        },
        {
          value: 'remix',
          label: 'Remix',
        },
        {
          value: 'astro',
          label: 'Astro',
        },
      ]

      const selectedFrameworks = ref<typeof frameworks>([])

      return { frameworks, selectedFrameworks }
    },
    template: `
      <Combobox v-model="selectedFrameworks" multiple by="label">
        <ComboboxAnchor as-child>
          <ComboboxTrigger as-child>
            <Button
              variant="outline"
              class="w-[280px] justify-between"
            >
              <span class="truncate">
                {{
                  selectedFrameworks.length > 0
                    ? selectedFrameworks.map(framework => framework.label).join(', ')
                    : 'Select frameworks...'
                }}
              </span>
              <ChevronsUpDownIcon class="opacity-50" />
            </Button>
          </ComboboxTrigger>
        </ComboboxAnchor>

        <ComboboxList class="w-[280px]" align="start">
          <ComboboxInput placeholder="Search framework..." />
          <ComboboxEmpty>No framework found.</ComboboxEmpty>
          <ComboboxGroup>
            <ComboboxItem
              :value="{ value: 'next.js', label: 'Next.js' }"
            >
              <div
                class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
                :data-selected="selectedFrameworks.some(f => f.value === 'next.js')"
              >
                <CheckIcon class="size-3.5 text-current" />
              </div>
              Next.js
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'sveltekit', label: 'SvelteKit' }"
            >
              <div
                class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
                :data-selected="selectedFrameworks.some(f => f.value === 'sveltekit')"
              >
                <CheckIcon class="size-3.5 text-current" />
              </div>
              SvelteKit
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'nuxt.js', label: 'Nuxt.js' }"
            >
              <div
                class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
                :data-selected="selectedFrameworks.some(f => f.value === 'nuxt.js')"
              >
                <CheckIcon class="size-3.5 text-current" />
              </div>
              Nuxt.js
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'remix', label: 'Remix' }"
            >
              <div
                class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
                :data-selected="selectedFrameworks.some(f => f.value === 'remix')"
              >
                <CheckIcon class="size-3.5 text-current" />
              </div>
              Remix
            </ComboboxItem>
            <ComboboxItem
              :value="{ value: 'astro', label: 'Astro' }"
            >
              <div
                class="border-input data-[selected=true]:border-primary data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground pointer-events-none size-4 shrink-0 rounded-[4px] border transition-all select-none *:[svg]:opacity-0 data-[selected=true]:*:[svg]:opacity-100"
                :data-selected="selectedFrameworks.some(f => f.value === 'astro')"
              >
                <CheckIcon class="size-3.5 text-current" />
              </div>
              Astro
            </ComboboxItem>
          </ComboboxGroup>
        </ComboboxList>
      </Combobox>`,
  }),
}

/**
 * A combobox built with the `Popover` and the `Command` components.
 */
export const WithListbox: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ChevronsUpDownIcon,
      Button,
      Command,
      CommandEmpty,
      CommandGroup,
      CommandInput,
      CommandItem,
      CommandList,
      Popover,
      PopoverContent,
      PopoverTrigger,
    },
    setup() {
      const frameworks = [
        {
          value: 'next.js',
          label: 'Next.js',
        },
        {
          value: 'sveltekit',
          label: 'SvelteKit',
        },
        {
          value: 'nuxt.js',
          label: 'Nuxt.js',
        },
        {
          value: 'remix',
          label: 'Remix',
        },
        {
          value: 'astro',
          label: 'Astro',
        },
      ]

      const open = ref(false)
      const value = ref('')

      const selectedFramework = computed(() =>
        frameworks.find((framework) => framework.value === value.value)
      )

      function selectFramework(selectedValue: string) {
        value.value = selectedValue === value.value ? '' : selectedValue
        open.value = false
      }

      return { open, value, selectedFramework, selectFramework, cn }
    },
    template: `
      <Popover v-model:open="open">
        <PopoverTrigger as-child>
          <Button
            variant="outline"
            role="combobox"
            :aria-expanded="open"
            class="w-[200px] justify-between"
          >
            {{ selectedFramework?.label || "Select framework..." }}
            <ChevronsUpDownIcon class="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-[200px] p-0">
          <Command>
            <CommandInput class="h-9" placeholder="Search framework..." />
            <CommandList>
              <CommandEmpty>No framework found.</CommandEmpty>
              <CommandGroup>
                <CommandItem
                  value="next.js"
                  @select="(ev) => {
                    selectFramework(ev.detail.value)
                  }"
                >
                  Next.js
                  <CheckIcon
                    :class="cn('ml-auto', value === 'next.js' ? 'opacity-100' : 'opacity-0')"
                  />
                </CommandItem>
                <CommandItem
                  value="sveltekit"
                  @select="(ev) => {
                    selectFramework(ev.detail.value)
                  }"
                >
                  SvelteKit
                  <CheckIcon
                    :class="cn('ml-auto', value === 'sveltekit' ? 'opacity-100' : 'opacity-0')"
                  />
                </CommandItem>
                <CommandItem
                  value="nuxt.js"
                  @select="(ev) => {
                    selectFramework(ev.detail.value)
                  }"
                >
                  Nuxt.js
                  <CheckIcon
                    :class="cn('ml-auto', value === 'nuxt.js' ? 'opacity-100' : 'opacity-0')"
                  />
                </CommandItem>
                <CommandItem
                  value="remix"
                  @select="(ev) => {
                    selectFramework(ev.detail.value)
                  }"
                >
                  Remix
                  <CheckIcon
                    :class="cn('ml-auto', value === 'remix' ? 'opacity-100' : 'opacity-0')"
                  />
                </CommandItem>
                <CommandItem
                  value="astro"
                  @select="(ev) => {
                    selectFramework(ev.detail.value)
                  }"
                >
                  Astro
                  <CheckIcon
                    :class="cn('ml-auto', value === 'astro' ? 'opacity-100' : 'opacity-0')"
                  />
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>`,
  }),
}
