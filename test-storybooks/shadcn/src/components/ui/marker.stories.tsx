import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { Spinner } from "@/components/ui/spinner"
import {
  BookOpenCheck,
  FileTextIcon,
  GitBranchIcon,
  RotateCcwIcon,
  SearchIcon,
} from "lucide-react"
import { toast } from "sonner"

import preview from "#.storybook/preview"

/**
 * Displays an inline status, system note, bordered row, or labeled separator in a conversation.
 *
 * The `Marker` component displays inline conversation markers such as status updates, system notes, bordered rows, and labeled separators. Compose it with [`Message`](/docs/components/message) in a conversation thread.
 */
const meta = preview.meta({ title: "Components/Marker", component: Marker })

export const Demo = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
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
      <MarkerContent className="shimmer">Thinking...</MarkerContent>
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
  </div>
))

/**
 * Use `variant` to switch between an inline marker, bordered row, and labeled separator.
 *
 * | Variant     | Description                                          |
 * | ----------- | ---------------------------------------------------- |
 * | `default`   | An inline marker for status, notes, and actions.     |
 * | `border`    | A default marker with a bottom border under the row. |
 * | `separator` | A centered label with divider lines on each side.    |
 */
export const Variants = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Marker>
      <MarkerContent>A default marker for inline notes.</MarkerContent>
    </Marker>
    <Marker variant="separator">
      <MarkerContent>A separator marker</MarkerContent>
    </Marker>
    <Marker variant="border">
      <MarkerContent>A border marker for row boundaries.</MarkerContent>
    </Marker>
  </div>
))

/** Set `role="status"` and include a [`Spinner`](/docs/components/spinner) for streaming or in-progress markers so updates are announced. */
export const Status = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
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
  </div>
))

/** Add the [`shimmer`](/docs/utils/shimmer) utility class to `MarkerContent` for an animated streaming-text effect. The utility ships with the `shadcn` package — see the shimmer docs for installation. */
export const Shimmer = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Marker role="status">
      <MarkerContent className="shimmer">Thinking...</MarkerContent>
    </Marker>
    <Marker variant="separator" role="status">
      <MarkerContent className="shimmer">Reading 4 files</MarkerContent>
    </Marker>
  </div>
))

/** Use the `separator` variant for labeled dividers, such as dates or section breaks, in a conversation. A [Checkpoint](/docs/ai-elements/base/checkpoint) is a separator with a button that restores the thread to that point. */
export const Separator = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Marker variant="separator">
      <MarkerContent>Today</MarkerContent>
    </Marker>
    <Marker variant="separator">
      <MarkerContent>Worked for 42s</MarkerContent>
    </Marker>
    <Marker variant="separator">
      <MarkerContent>Conversation compacted</MarkerContent>
    </Marker>
  </div>
))

/** Use the `border` variant for status rows that should keep the default marker alignment while separating the next row. */
export const Border = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-3 py-12">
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
  </div>
))

/** Use `MarkerIcon` to render an icon alongside the content. Use `flex-col` to stack the icon above the content. */
export const Icon = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-12 py-12">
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
    <Marker className="flex-col">
      <MarkerIcon>
        <BookOpenCheck />
      </MarkerIcon>
      <MarkerContent>Syncing completed</MarkerContent>
    </Marker>
  </div>
))

/**
 * Turn a marker into a link or button with the `render` prop on `Marker`.
 *
 * ```tsx showLineNumbers
 * import { Marker, MarkerContent } from "@/components/ui/marker"
 *
 * export function MarkerLinkDemo() {
 *   return (
 *     <Marker render={<a href="#" />}>
 *       <MarkerContent>View the pull request</MarkerContent>
 *     </Marker>
 *   )
 * }
 * ```
 */
export const LinkButton = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Marker render={<a href="#links-and-buttons" />}>
      <MarkerIcon>
        <GitBranchIcon />
      </MarkerIcon>
      <MarkerContent>View the pull request</MarkerContent>
    </Marker>
    <Marker
      render={
        <button
          type="button"
          className="transition-colors hover:text-foreground"
          onClick={() => toast("You clicked the revert button")}
        />
      }
    >
      <MarkerIcon>
        <RotateCcwIcon />
      </MarkerIcon>
      <MarkerContent>Revert this change</MarkerContent>
    </Marker>
  </div>
))
