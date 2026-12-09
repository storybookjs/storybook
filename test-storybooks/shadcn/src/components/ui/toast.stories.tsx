import { Button } from "@/components/ui/button"
import { Toast, toast } from "@/components/ui/toast"

import preview from "#.storybook/preview"

/** A succinct message that is displayed temporarily. */
const meta = preview.meta({ title: "Components/Toast", component: Toast })

export const Demo = meta.story(() => (
  <Button
    variant="outline"
    onClick={() => {
      const id = toast.add({
        title: "Event created",
        description: "Sunday, December 3 at 9:00 AM",
        actionProps: {
          children: "Undo",
          onClick() {
            toast.close(id)
          },
        },
      })
    }}
  >
    Show Toast
  </Button>
))

/**
 * Set the `type` option to render a status icon. The built-in renderer recognizes
 * `success`, `info`, `warning`, `error`, and `loading`.
 */
export const Types = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Button
      variant="outline"
      onClick={() => toast.add({ description: "Event has been created." })}
    >
      Default
    </Button>
    <Button
      variant="outline"
      onClick={() =>
        toast.add({
          type: "success",
          description: "Event has been created.",
        })
      }
    >
      Success
    </Button>
    <Button
      variant="outline"
      onClick={() =>
        toast.add({
          type: "info",
          description: "Arrive 10 minutes before the event.",
        })
      }
    >
      Info
    </Button>
    <Button
      variant="outline"
      onClick={() =>
        toast.add({
          type: "warning",
          description: "The event cannot start before 8:00 AM.",
        })
      }
    >
      Warning
    </Button>
    <Button
      variant="outline"
      onClick={() =>
        toast.add({
          type: "error",
          description: "The event could not be created.",
          priority: "high",
        })
      }
    >
      Error
    </Button>
  </div>
))

/**
 * Use `toast.promise` to update one toast as an asynchronous task moves through
 * loading, success, and error states.
 */
export const ToastPromise = meta.story(() => (
  <Button
    variant="outline"
    onClick={() =>
      toast.promise(
        new Promise<{ name: string }>((resolve) => {
          window.setTimeout(() => resolve({ name: "Event" }), 2000)
        }),
        {
          loading: "Creating event…",
          success: (data) => `${data.name} created.`,
          error: "Could not create event.",
        }
      )
    }
  >
    Create Event
  </Button>
))
