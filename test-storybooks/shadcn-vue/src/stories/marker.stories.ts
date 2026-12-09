import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { BookOpenCheck, FileTextIcon, GitBranchIcon, RotateCcwIcon, SearchIcon } from '@lucide/vue';
import { toast } from 'vue-sonner';
import { Marker, MarkerContent, MarkerIcon } from '@/components/ui/marker';
import { Spinner } from '@/components/ui/spinner';

/**
 * Displays an inline status, system note, bordered row, or labeled separator in a conversation.
 */
const meta = {
  title: 'Components/Marker',
  component: Marker,
} satisfies Meta<typeof Marker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { GitBranchIcon, SearchIcon, Marker, MarkerContent, MarkerIcon, Spinner },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker>
          <MarkerIcon>
            <GitBranchIcon />
          </MarkerIcon>
          <MarkerContent>Switched to a new branch</MarkerContent>
        </Marker>
        <Marker role="status">
          <MarkerIcon>
            <Spinner />
          </MarkerIcon>
          <MarkerContent class="shimmer">
            Thinking...
          </MarkerContent>
        </Marker>
        <Marker variant="separator">
          <MarkerContent>Conversation compacted</MarkerContent>
        </Marker>
        <Marker>
          <MarkerIcon>
            <SearchIcon />
          </MarkerIcon>
          <MarkerContent>Explored 4 files</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Use `variant` to switch between an inline marker, bordered row, and labeled separator.
 *
 * | Variant     | Description                                          |
 * | ----------- | ---------------------------------------------------- |
 * | `default`   | An inline marker for status, notes, and actions.     |
 * | `border`    | A default marker with a bottom border under the row. |
 * | `separator` | A centered label with divider lines on each side.    |
 */
export const Variants: Story = {
  render: () => ({
    components: { Marker, MarkerContent },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker>
          <MarkerContent>A default marker for inline notes.</MarkerContent>
        </Marker>
        <Marker variant="separator">
          <MarkerContent>A separator marker</MarkerContent>
        </Marker>
        <Marker variant="border">
          <MarkerContent>A border marker for row boundaries.</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Set `role="status"` and include a [`Spinner`](/docs/components/spinner) for streaming or in-progress markers so updates are announced.
 */
export const Status: Story = {
  render: () => ({
    components: { Marker, MarkerContent, MarkerIcon, Spinner },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker role="status">
          <MarkerIcon>
            <Spinner />
          </MarkerIcon>
          <MarkerContent>Compacting conversation</MarkerContent>
        </Marker>
        <Marker variant="separator" role="status">
          <MarkerIcon>
            <Spinner />
          </MarkerIcon>
          <MarkerContent>Running tests</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Add the [`shimmer`](/docs/utilities/shimmer) utility class to `MarkerContent` for an animated streaming-text effect. The utility ships with the `shadcn-vue` package — see the shimmer docs for installation.
 */
export const Shimmer: Story = {
  render: () => ({
    components: { Marker, MarkerContent },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker role="status">
          <MarkerContent class="shimmer">
            Thinking...
          </MarkerContent>
        </Marker>
        <Marker variant="separator" role="status">
          <MarkerContent class="shimmer">
            Reading 4 files
          </MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Use the `separator` variant for labeled dividers, such as dates or section breaks, in a conversation. A [Checkpoint](/docs/ai-elements/checkpoint) is a separator with a button that restores the thread to that point.
 */
export const Separator: Story = {
  render: () => ({
    components: { Marker, MarkerContent },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker variant="separator">
          <MarkerContent>Today</MarkerContent>
        </Marker>
        <Marker variant="separator">
          <MarkerContent>Worked for 42s</MarkerContent>
        </Marker>
        <Marker variant="separator">
          <MarkerContent>Conversation compacted</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Use the `border` variant for status rows that should keep the default marker alignment while separating the next row.
 */
export const Border: Story = {
  render: () => ({
    components: { FileTextIcon, GitBranchIcon, SearchIcon, Marker, MarkerContent, MarkerIcon },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-3 py-12">
        <Marker variant="border">
          <MarkerIcon>
            <GitBranchIcon />
          </MarkerIcon>
          <MarkerContent>Switched to release-candidate</MarkerContent>
        </Marker>
        <Marker variant="border">
          <MarkerIcon>
            <SearchIcon />
          </MarkerIcon>
          <MarkerContent>Reviewed 8 related files</MarkerContent>
        </Marker>
        <Marker variant="border">
          <MarkerIcon>
            <FileTextIcon />
          </MarkerIcon>
          <MarkerContent>Opened implementation notes</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Use `MarkerIcon` to render an icon alongside the content. Use `flex-col` to stack the icon above the content.
 */
export const WithIcon: Story = {
  render: () => ({
    components: { BookOpenCheck, GitBranchIcon, SearchIcon, Marker, MarkerContent, MarkerIcon },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-12 py-12">
        <Marker>
          <MarkerIcon>
            <GitBranchIcon />
          </MarkerIcon>
          <MarkerContent>Switched to a new branch</MarkerContent>
        </Marker>
        <Marker variant="separator">
          <MarkerIcon>
            <SearchIcon />
          </MarkerIcon>
          <MarkerContent>Explored 4 files</MarkerContent>
        </Marker>
        <Marker class="flex-col">
          <MarkerIcon>
            <BookOpenCheck />
          </MarkerIcon>
          <MarkerContent>Syncing completed</MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Turn a marker into a link or button with the `render` prop on `Marker`.
 *
 * ```tsx showLineNumbers
 * import { Marker, MarkerContent } from "@/components/ui/marker"
 *
 * <template>
 *   <Marker as-child>
 *     <a href="#links-and-buttons">
 *       <MarkerIcon>
 *         <GitBranchIcon />
 *       </MarkerIcon>
 *       <MarkerContent>View the pull request</MarkerContent>
 *     </a>
 *   </Marker>
 * </template>
 * ```
 */
export const LinksAndButtons: Story = {
  name: 'Links and Buttons',
  render: () => ({
    components: { GitBranchIcon, RotateCcwIcon, Marker, MarkerContent, MarkerIcon },
    setup() {
      return { toast };
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Marker as-child>
          <a href="#links-and-buttons">
            <MarkerIcon>
              <GitBranchIcon />
            </MarkerIcon>
            <MarkerContent>View the pull request</MarkerContent>
          </a>
        </Marker>
        <Marker as-child>
          <button
            type="button"
            class="transition-colors hover:text-foreground"
            @click="() => toast('You clicked the revert button')"
          >
            <MarkerIcon>
              <RotateCcwIcon />
            </MarkerIcon>
            <MarkerContent>Revert this change</MarkerContent>
          </button>
        </Marker>
      </div>`,
  }),
};
