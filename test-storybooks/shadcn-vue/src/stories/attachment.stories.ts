import type { Meta, StoryObj } from '@storybook/vue3-vite'
import {
  CheckIcon,
  ClockIcon,
  CopyIcon,
  FileCodeIcon,
  FileSearchIcon,
  FileTextIcon,
  FileWarningIcon,
  type LucideIcon,
  RefreshCwIcon,
  TableIcon,
  XIcon,
} from '@lucide/vue'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '@/components/ui/attachment'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

/**
 * Displays a file or image attachment with media, metadata, upload state, and actions.
 *
 * The `Attachment` component displays a file or image attachment, its media, name, and metadata, with optional actions and upload state. Use it for files and images in chat composers, message threads, and upload lists.
 */
const meta = {
  title: 'Components/Attachment',
  component: Attachment,
} satisfies Meta<typeof Attachment>

export default meta

type Story = StoryObj<typeof meta>

export const Demo: Story = {
  render: () => ({
    components: {
      FileCodeIcon,
      XIcon,
      Attachment,
      AttachmentAction,
      AttachmentActions,
      AttachmentContent,
      AttachmentDescription,
      AttachmentGroup,
      AttachmentMedia,
      AttachmentTitle,
      Spinner,
    },
    template: `
      <div class="mx-auto flex w-full max-w-sm flex-col gap-3 py-12">
        <AttachmentGroup>
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80" alt="Workspace">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>workspace.png</AttachmentTitle>
              <AttachmentDescription>PNG · 820 KB</AttachmentDescription>
            </AttachmentContent>
          </Attachment>
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80" alt="Desk">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>desk-reference.jpg</AttachmentTitle>
              <AttachmentDescription>JPG · 1.1 MB</AttachmentDescription>
            </AttachmentContent>
          </Attachment>
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80" alt="Office">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>office-reference.jpg</AttachmentTitle>
              <AttachmentDescription>JPG · 940 KB</AttachmentDescription>
            </AttachmentContent>
          </Attachment>
        </AttachmentGroup>
        <Attachment state="uploading" class="w-full">
          <AttachmentMedia>
            <Spinner />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>sales-dashboard.pdf</AttachmentTitle>
            <AttachmentDescription>Uploading · 64%</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Cancel upload">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
        <Attachment class="w-full">
          <AttachmentMedia>
            <FileCodeIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>message-renderer.vue</AttachmentTitle>
            <AttachmentDescription>TypeScript · 12 KB</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Remove message-renderer.vue">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      </div>`,
  }),
}

/**
 * Set `variant="image"` on `AttachmentMedia` and render an `<img>` inside it. Use `orientation="vertical"` to stack the media above the content.
 */
export const Image: Story = {
  render: () => ({
    components: {
      XIcon,
      Attachment,
      AttachmentAction,
      AttachmentActions,
      AttachmentContent,
      AttachmentDescription,
      AttachmentGroup,
      AttachmentMedia,
      AttachmentTitle,
      AttachmentTrigger,
    },
    template: `
      <div class="mx-auto w-full max-w-sm py-12">
        <AttachmentGroup class="w-full">
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80" alt="Workspace">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>workspace.png</AttachmentTitle>
              <AttachmentDescription>PNG · 820 KB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove workspace.png">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
            <AttachmentTrigger
              as-child
            >
              <a
                href="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
                target="_blank"
                rel="noreferrer"
                aria-label="Open workspace.png"
              />
            </AttachmentTrigger>
          </Attachment>
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80" alt="Desk">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>desk-reference.jpg</AttachmentTitle>
              <AttachmentDescription>JPG · 1.1 MB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove desk-reference.jpg">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
            <AttachmentTrigger
              as-child
            >
              <a
                href="https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80"
                target="_blank"
                rel="noreferrer"
                aria-label="Open desk-reference.jpg"
              />
            </AttachmentTrigger>
          </Attachment>
          <Attachment orientation="vertical">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80" alt="Office">
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>office-reference.jpg</AttachmentTitle>
              <AttachmentDescription>JPG · 940 KB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove office-reference.jpg">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
            <AttachmentTrigger
              as-child
            >
              <a
                href="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop&q=80"
                target="_blank"
                rel="noreferrer"
                aria-label="Open office-reference.jpg"
              />
            </AttachmentTrigger>
          </Attachment>
        </AttachmentGroup>
      </div>`,
  }),
}

/**
 * Set `state` to reflect the upload lifecycle. `uploading` and `processing` shimmer the title, and `error` switches to a destructive treatment.
 */
export const States: Story = {
  render: () => ({
    components: {
      CheckIcon,
      ClockIcon,
      FileTextIcon,
      FileWarningIcon,
      RefreshCwIcon,
      XIcon,
      Attachment,
      AttachmentAction,
      AttachmentActions,
      AttachmentContent,
      AttachmentDescription,
      AttachmentMedia,
      AttachmentTitle,
      Spinner,
    },
    template: `
      <div class="mx-auto flex w-full max-w-sm flex-col gap-2 py-12">
        <Attachment state="idle" class="w-full">
          <AttachmentMedia>
            <ClockIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>selected-file.pdf</AttachmentTitle>
            <AttachmentDescription>Ready to upload</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Remove selected-file.pdf">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
        <Attachment state="uploading" class="w-full">
          <AttachmentMedia>
            <Spinner />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>design-system.zip</AttachmentTitle>
            <AttachmentDescription>Uploading · 64%</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Cancel upload">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
        <Attachment state="processing" class="w-full">
          <AttachmentMedia>
            <FileTextIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>market-research.pdf</AttachmentTitle>
            <AttachmentDescription>Processing document</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Remove market-research.pdf">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
        <Attachment state="error" class="w-full">
          <AttachmentMedia>
            <FileWarningIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>financial-model.xlsx</AttachmentTitle>
            <AttachmentDescription>
              Upload failed. Try again.
            </AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Retry upload">
              <RefreshCwIcon />
            </AttachmentAction>
            <AttachmentAction aria-label="Remove financial-model.xlsx">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
        <Attachment state="done" class="w-full">
          <AttachmentMedia>
            <CheckIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>uploaded-report.pdf</AttachmentTitle>
            <AttachmentDescription>Uploaded · 1.8 MB</AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction aria-label="Remove uploaded-report.pdf">
              <XIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      </div>`,
  }),
}

/**
 * Use `size` to switch between `default`, `sm`, and `xs`.
 */
export const Sizes: Story = {
  render: () => ({
    components: {
      FileTextIcon,
      Attachment,
      AttachmentContent,
      AttachmentDescription,
      AttachmentMedia,
      AttachmentTitle,
    },
    template: `
      <div class="mx-auto flex w-full max-w-sm flex-col gap-3 py-12">
        <Attachment size="default" class="w-full">
          <AttachmentMedia>
            <FileTextIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>Default attachment</AttachmentTitle>
            <AttachmentDescription>PDF · 2.4 MB</AttachmentDescription>
          </AttachmentContent>
        </Attachment>
        <Attachment size="sm" class="w-full">
          <AttachmentMedia>
            <FileTextIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>Small attachment</AttachmentTitle>
            <AttachmentDescription>PDF · 2.4 MB</AttachmentDescription>
          </AttachmentContent>
        </Attachment>
        <Attachment size="xs" class="w-full">
          <AttachmentMedia>
            <FileTextIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>Extra small attachment</AttachmentTitle>
          </AttachmentContent>
        </Attachment>
      </div>`,
  }),
}

/**
 * Wrap attachments in `AttachmentGroup` to lay them out in a horizontally scrollable, snapping row with an edge fade.
 */
export const Group: Story = {
  render: () => ({
    components: {
      FileCodeIcon,
      FileTextIcon,
      TableIcon,
      XIcon,
      Attachment,
      AttachmentAction,
      AttachmentActions,
      AttachmentContent,
      AttachmentDescription,
      AttachmentGroup,
      AttachmentMedia,
      AttachmentTitle,
    },
    setup() {
      interface Item {
        name: string
        meta: string
        icon?: LucideIcon
        src?: string
      }

      return {}
    },
    template: `
      <div class="mx-auto w-full max-w-sm py-12">
        <AttachmentGroup class="w-full">
          <Attachment class="w-64">

            <AttachmentMedia>
              <FileTextIcon />
            </AttachmentMedia>

            <AttachmentContent>
              <AttachmentTitle>briefing-notes.pdf</AttachmentTitle>
              <AttachmentDescription>PDF · 1.4 MB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove briefing-notes.pdf">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
          <Attachment class="w-64">
            <AttachmentMedia variant="image">
              <img src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80" alt="workspace.png">
            </AttachmentMedia>


            <AttachmentContent>
              <AttachmentTitle>workspace.png</AttachmentTitle>
              <AttachmentDescription>PNG · 820 KB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove workspace.png">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
          <Attachment class="w-64">

            <AttachmentMedia>
              <TableIcon />
            </AttachmentMedia>

            <AttachmentContent>
              <AttachmentTitle>customers.csv</AttachmentTitle>
              <AttachmentDescription>CSV · 18 KB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove customers.csv">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
          <Attachment class="w-64">

            <AttachmentMedia>
              <FileCodeIcon />
            </AttachmentMedia>

            <AttachmentContent>
              <AttachmentTitle>renderer.vue</AttachmentTitle>
              <AttachmentDescription>Vue · 12 KB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove renderer.vue">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
        </AttachmentGroup>
      </div>`,
  }),
}

/**
 * Add an `AttachmentTrigger` to make the whole card open a link or dialog. It fills the card behind the actions, so the actions stay clickable.
 *
 * ```vue showLineNumbers
 * <template>
 *   <Dialog>
 *     <Attachment>
 *       <!-- media, content, actions -->
 *       <DialogTrigger as-child>
 *         <AttachmentTrigger aria-label="Preview research-summary.pdf" />
 *       </DialogTrigger>
 *     </Attachment>
 *     <DialogContent>
 *       <!-- ... -->
 *     </DialogContent>
 *   </Dialog>
 * </template>
 * ```
 */
export const Trigger: Story = {
  render: () => ({
    components: {
      CopyIcon,
      FileSearchIcon,
      XIcon,
      Attachment,
      AttachmentAction,
      AttachmentActions,
      AttachmentContent,
      AttachmentDescription,
      AttachmentMedia,
      AttachmentTitle,
      AttachmentTrigger,
      Dialog,
      DialogContent,
      DialogDescription,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
    },
    template: `
      <div class="mx-auto w-full max-w-sm py-12">
        <Dialog>
          <Attachment class="w-full">
            <AttachmentMedia>
              <FileSearchIcon />
            </AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>research-summary.pdf</AttachmentTitle>
              <AttachmentDescription>Open preview dialog</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Copy link">
                <CopyIcon />
              </AttachmentAction>
              <AttachmentAction aria-label="Remove research-summary.pdf">
                <XIcon />
              </AttachmentAction>
            </AttachmentActions>
            <DialogTrigger as-child>
              <AttachmentTrigger aria-label="Preview research-summary.pdf" />
            </DialogTrigger>
          </Attachment>

          <DialogContent class="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>research-summary.pdf</DialogTitle>
              <DialogDescription>
                The attachment trigger fills the card and opens the dialog, while
                the actions stay independently clickable above it.
              </DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      </div>`,
  }),
}
