import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { Toaster } from '@/components/ui/sonner'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

/** An opinionated toast component for Vue. */
const meta = {
  title: 'Components/Sonner',
  component: Toaster,
} satisfies Meta<typeof Toaster>

export default meta

type Story = StoryObj<typeof meta>

export const Demo: Story = {
  render: () => ({
    components: { Button },
    setup() {
      return { toast }
    },
    template: `
      <Button
        variant="outline"
        @click="() =>
          toast('Event has been created', {
            description: 'Sunday, December 03, 2023 at 9:00 AM',
            action: {
              label: 'Undo',
              onClick: () => console.log('Undo'),
            },
          })
        "
      >
        Show Toast
      </Button>`,
  }),
}

export const Types: Story = {
  render: () => ({
    components: { Button },
    setup() {
      function handlePromiseClick() {
        toast.promise<{ name: string }>(
          () => new Promise((resolve) => setTimeout(() => resolve({ name: 'Event' }), 2000)),
          {
            loading: 'Loading...',
            success: (data: { name: string }) => `${data.name} has been created`,
            error: 'Error',
          }
        )
      }

      return { handlePromiseClick, toast }
    },
    template: `
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" @click="() => toast('Event has been created')">
          Default
        </Button>
        <Button
          variant="outline"
          @click="() => toast.success('Event has been created')"
        >
          Success
        </Button>
        <Button
          variant="outline"
          @click="() =>
            toast.info('Be at the area 10 minutes before the event time')
          "
        >
          Info
        </Button>
        <Button
          variant="outline"
          @click="() =>
            toast.warning('Event start time cannot be earlier than 8am')
          "
        >
          Warning
        </Button>
        <Button
          variant="outline"
          @click="() => toast.error('Event has not been created')"
        >
          Error
        </Button>
        <Button
          variant="outline"
          @click="handlePromiseClick"
        >
          Promise
        </Button>
      </div>`,
  }),
}

export const WithDialog: Story = {
  render: () => ({
    components: {
      Button,
      Dialog,
      DialogContent,
      DialogDescription,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
    },
    setup() {
      return { toast }
    },
    template: `
      <Dialog>
        <DialogTrigger as-child>
          <Button variant="outline">
            Dialog with toast
          </Button>
        </DialogTrigger>
        <DialogContent
          class="sm:max-w-md"
          @interact-outside="event => {
            const target = event.target;
            if (target?.closest('[data-sonner-toaster]')) return event.preventDefault()
          }"
        >
          <DialogHeader>
            <DialogTitle>Vue Sonner Toast</DialogTitle>
            <DialogDescription> Dialog with toast </DialogDescription>
          </DialogHeader>
          <div class="grid gap-4">
            <Button
              size="sm"
              class="px-3"
              @click="
                () => {
                  toast('Event has been created', {
                    description: 'Sunday, December 03, 2023 at 9:00 AM',
                    action: {
                      label: 'Undo',
                      onClick: () => console.log('Undo'),
                    },
                  });
                }
              "
            >
              Toast
            </Button>
          </div>
        </DialogContent>
      </Dialog>`,
  }),
}
