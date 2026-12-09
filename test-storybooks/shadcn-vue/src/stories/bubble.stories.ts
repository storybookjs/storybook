import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { CheckIcon, ChevronDownIcon, InfoIcon } from '@lucide/vue';
import { computed, ref } from 'vue';
import { toast } from 'vue-sonner';
import { Bubble, BubbleContent, BubbleGroup, BubbleReactions } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * Displays conversational content in a message bubble. Supports variants, alignment, grouping, reactions, and collapsible content.
 *
 * The `Bubble` component displays framed conversational content. Use it for chat text, short structured output, quoted replies, suggestions, and reactions.
 *
 * For full-featured chat interfaces, use the [`Message`](/docs/components/message) component. `Bubble` is intentionally scoped to the bubble surface. Place avatars, names, timestamps, metadata, and message-level actions in [`Message`](/docs/components/message).
 */
const meta = {
  title: 'Components/Bubble',
  component: Bubble,
} satisfies Meta<typeof Bubble>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Bubble, BubbleContent, BubbleGroup, BubbleReactions },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Bubble align="end">
          <BubbleContent>Hey there! what&apos;s up?</BubbleContent>
        </Bubble>
        <BubbleGroup>
          <Bubble variant="muted">
            <BubbleContent>Hey! Want to see chat bubbles?</BubbleContent>
          </Bubble>
          <Bubble variant="muted">
            <BubbleContent>
              I can group messages, switch sides, and keep the whole thread easy
              to scan.
            </BubbleContent>
            <BubbleReactions role="img" aria-label="Reaction: thumbs up">
              <span>👍</span>
            </BubbleReactions>
          </Bubble>
        </BubbleGroup>
        <Bubble align="end">
          <BubbleContent>Sure. Hit me with your best demo.</BubbleContent>
        </Bubble>
        <Bubble variant="muted">
          <BubbleContent>
            Yes. You are reading a demo that is demoing itself. Very meta. Very
            on-brand.
          </BubbleContent>
          <BubbleReactions
            role="img"
            aria-label="Reactions: thumbs up, fire, eyes, and 2 more"
          >
            <span>👍</span>
            <span>🔥</span>
            <span>👀</span>
            <span>+2</span>
          </BubbleReactions>
        </Bubble>
      </div>`,
  }),
};

/**
 * Use `variant` to change the visual treatment of the bubble.
 *
 * | Variant       | Description                                            |
 * | ------------- | ------------------------------------------------------ |
 * | `default`     | A strong primary bubble, usually for the current user. |
 * | `secondary`   | The standard neutral bubble for conversation content.  |
 * | `muted`       | A lower-emphasis bubble for quiet supporting content.  |
 * | `tinted`      | A subtle primary-tinted bubble.                        |
 * | `outline`     | A bordered bubble for secondary or rich content.       |
 * | `ghost`       | Unframed content for assistant text or rich content.   |
 * | `destructive` | A destructive bubble for error or failed actions.      |
 *
 * A bubble sizes to its content, up to 80% of the container width. The `ghost` variant removes the max-width so assistant text and rich content can span the full row.
 */
export const Variants: Story = {
  render: () => ({
    components: { Bubble, BubbleContent, BubbleReactions },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-12 py-12">
        <Bubble>
          <BubbleContent>This is the default primary bubble.</BubbleContent>
        </Bubble>
        <Bubble variant="secondary" align="end">
          <BubbleContent>This is the secondary variant.</BubbleContent>
        </Bubble>
        <Bubble variant="muted">
          <BubbleContent>
            This one is muted. It uses a lower emphasis color for the chat bubble.
          </BubbleContent>
          <BubbleReactions role="img" aria-label="Reaction: thumbs up">
            <span>👍</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="tinted" align="end">
          <BubbleContent>
            This one is tinted. The tint is a softer color derived from the
            primary color.
          </BubbleContent>
        </Bubble>
        <Bubble variant="outline">
          <BubbleContent>We can also use an outlined variant.</BubbleContent>
        </Bubble>
        <Bubble variant="destructive" align="end">
          <BubbleContent>Or a destructive variant with a reaction.</BubbleContent>
          <BubbleReactions role="img" aria-label="Reaction: fire">
            <span>🔥</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="ghost">
          <BubbleContent>
            Ghost bubbles work for assistant text, <b>markdown</b>, and other content that should not be framed.

            This is perfect for assistant messages that should not have a frame and can take the full width of the container. You can also render <code>code</code> in it.

            Ghost bubbles are full width and can take the full width of the container.
          </BubbleContent>
        </Bubble>
      </div>`,
  }),
};

/**
 * Use `align` on `Bubble` to align the bubble to the start or end of the conversation.
 *
 * | align   | Description                                        |
 * | ------- | -------------------------------------------------- |
 * | `start` | Align the bubble to the start of the conversation. |
 * | `end`   | Align the bubble to the end of the conversation.   |
 *
 * **Note:** When building chat interfaces, you probably want to set `align` on the `Message` component itself. Bubbles inside `MessageContent` automatically follow the message alignment.
 */
export const Alignment: Story = {
  render: () => ({
    components: { Bubble, BubbleContent },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Bubble variant="muted">
          <BubbleContent>
            This bubble is aligned to the start. This is the default alignment.
          </BubbleContent>
        </Bubble>
        <Bubble align="end">
          <BubbleContent>
            This bubble is aligned to the end. Use this for user messages.
          </BubbleContent>
        </Bubble>
      </div>`,
  }),
};

/**
 * Use `BubbleGroup` to group consecutive bubbles from the same sender. Note the `align` prop should be set on the `Bubble` component itself, not the `BubbleGroup` component.
 *
 * ```text
 * BubbleGroup
 * ├── Bubble
 * │   └── BubbleContent
 * └── Bubble
 *     └── BubbleContent
 * ```
 */
export const BubbleGroupExample: Story = {
  name: 'Bubble Group',
  render: () => ({
    components: { Bubble, BubbleContent, BubbleGroup, BubbleReactions },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Bubble variant="muted">
          <BubbleContent>Can you tell me what&apos;s the issue?</BubbleContent>
        </Bubble>
        <BubbleGroup>
          <Bubble align="end">
            <BubbleContent>You tell me!</BubbleContent>
          </Bubble>
          <Bubble align="end">
            <BubbleContent>It worked yesterday. You broke it!</BubbleContent>
          </Bubble>
          <Bubble align="end">
            <BubbleContent>Find the bug and fix it.</BubbleContent>
            <BubbleReactions aria-label="Reactions: eyes" align="start">
              <span>👀</span>
            </BubbleReactions>
          </Bubble>
        </BubbleGroup>
        <Bubble variant="muted">
          <BubbleContent>
            Want me to diff yesterday&apos;s you against today&apos;s you?
            It&apos;s a bit embarrassing.
          </BubbleContent>
        </Bubble>
      </div>`,
  }),
};

/**
 * Use `as-child` to merge `BubbleContent` styling and attributes onto a link or button passed through its default slot.
 *
 * ```vue showLineNumbers
 * <script setup lang="ts">
 * import { Bubble, BubbleContent } from '@/components/ui/bubble'
 * </script>
 *
 * <template>
 *   <Bubble variant="muted">
 *     <BubbleContent as-child>
 *       <button type="button">Click here</button>
 *     </BubbleContent>
 *   </Bubble>
 * </template>
 * ```
 */
export const LinksAndButtons: Story = {
  name: 'Links and Buttons',
  render: () => ({
    components: { Bubble, BubbleContent, BubbleGroup },
    setup() {
      return { toast };
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Bubble variant="muted">
          <BubbleContent>How can I help you today?</BubbleContent>
        </Bubble>
        <BubbleGroup>
          <Bubble variant="tinted" align="end">
            <BubbleContent as-child>
              <button type="button" @click="() => toast('You clicked forgot password')">
                I forgot my password
              </button>
            </BubbleContent>
          </Bubble>
          <Bubble variant="tinted" align="end">
            <BubbleContent as-child>
              <button type="button" @click="() => toast('You clicked help with subscription')">
                I need help with my subscription
              </button>
            </BubbleContent>
          </Bubble>
          <Bubble variant="tinted" align="end">
            <BubbleContent as-child>
              <button
                type="button"
                @click="() =>
                  toast('You clicked something else. Talk to a human.')"
              >
                Something else. Talk to a human.
              </button>
            </BubbleContent>
          </Bubble>
        </BubbleGroup>
      </div>`,
  }),
};

/**
 * Use `BubbleReactions` for bubble reactions. You can use it to display reactions or quick action buttons. Use `side` and `align` to position the row — `side="top"` anchors it to the upper edge. Reactions overlap the bubble edge, so leave vertical space between rows — the examples below use a larger `gap` for this reason.
 */
export const Reactions: Story = {
  render: () => ({
    components: { Bubble, BubbleContent, BubbleReactions, Button },
    setup() {
      return { toast };
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-12 py-12">
        <Bubble variant="muted" align="end">
          <BubbleContent>
            I don&apos;t need tests, I know my code works.
          </BubbleContent>
          <BubbleReactions
            align="start"
            role="img"
            aria-label="Reactions: thumbs up, surprised"
          >
            <span>👍</span>
            <span>😮</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="muted">
          <BubbleContent>
            Bold. Fine I&apos;ll add some tests. I&apos;ll let you know when
            they&apos;re done.
          </BubbleContent>
          <BubbleReactions
            role="img"
            aria-label="Reactions: eyes, rocket, and 2 more"
          >
            <span>👀</span>
            <span>🚀</span>
            <span>+2</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="default" align="end">
          <BubbleContent>
            Tests passed on the first try. All 142 of them. Looking good!
          </BubbleContent>
          <BubbleReactions
            side="top"
            align="start"
            role="img"
            aria-label="Reactions: party popper, clapping hands"
          >
            <span>🎉</span>
            <span>👏</span>
          </BubbleReactions>
        </Bubble>
        <Bubble variant="destructive">
          <BubbleContent>Are you sure I can run this command?</BubbleContent>
          <BubbleReactions>
            <Button
              variant="ghost"
              size="sm"
              @click="() => toast.success('You clicked yes, running command...')"
            >
              Yes, run it
            </Button>
          </BubbleReactions>
        </Bubble>
      </div>`,
  }),
};

/**
 * Long bubble content can be composed with [`Collapsible`](/docs/components/collapsible) to allow for a show more or show less interaction. Use the `CollapsibleTrigger` component to trigger the collapsible content.
 */
export const ShowMoreCollapsible: Story = {
  name: 'Show More / Collapsible',
  render: () => ({
    components: { ChevronDownIcon, Bubble, BubbleContent, Button, Collapsible, CollapsibleTrigger },
    setup() {
      const text = `The accessibility review found two focus states that were visually too subtle in dark mode.

I checked the dialog, menu, and drawer paths because each one renders focusable controls inside a layered surface.

The dialog and drawer are fine. The menu needs the hover and focus tokens split so keyboard focus stays visible when the pointer is not involved.

I also recommend keeping the change in the style file instead of the primitive so the other themes can choose their own focus treatment later.`;

      const previewLength = 180;
      const open = ref(false);
      const preview = computed(() => `${text.slice(0, previewLength)}...`);
      const isLong = computed(() => text.length > previewLength);

      return { text, open, preview, isLong };
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Bubble variant="muted">
          <BubbleContent>How can I help you today?</BubbleContent>
        </Bubble>

        <Bubble variant="muted" align="end">
          <BubbleContent class="whitespace-pre-line">
            <Collapsible v-model:open="open">
              <div>{{ (open || !isLong) ? text : preview }}</div>
              <template v-if="isLong">
                <CollapsibleTrigger as-child>
                  <Button variant="link" class="group/collapsible gap-1 p-0 text-muted-foreground">
                    {{ open ? "Show less" : "Show more" }}
                    <ChevronDownIcon
                      data-icon="inline-end"
                      class="group-data-[state=open]/collapsible:rotate-180 size-4"
                    />
                  </Button>
                </CollapsibleTrigger>
              </template>
            </Collapsible>
          </BubbleContent>
        </Bubble>
      </div>`,
  }),
};

/**
 * Wrap a bubble in a [`Tooltip`](/docs/components/tooltip) to reveal metadata on hover, such as when a message was read.
 */
export const TooltipExample: Story = {
  name: 'Tooltip',
  render: () => ({
    components: {
      CheckIcon,
      Bubble,
      BubbleContent,
      BubbleReactions,
      Button,
      Tooltip,
      TooltipContent,
      TooltipTrigger,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-4 py-12">
        <Bubble variant="secondary">
          <BubbleContent>Did you remove the stale route?</BubbleContent>
        </Bubble>
        <Bubble align="end">
          <BubbleContent>Yes, removed it from the registry.</BubbleContent>
          <BubbleReactions>
            <Tooltip>
              <TooltipTrigger as-child>
                <Button variant="ghost" size="icon-sm" class="rounded-full">
                  <CheckIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Read on Jan 5, 2026 at 4:32 PM</TooltipContent>
            </Tooltip>
          </BubbleReactions>
        </Bubble>
      </div>`,
  }),
};

/**
 * Pair a bubble with a [`Popover`](/docs/components/popover) to surface more information on demand, such as the full error message for a failed action.
 */
export const PopoverExample: Story = {
  name: 'Popover',
  render: () => ({
    components: {
      InfoIcon,
      Bubble,
      BubbleContent,
      BubbleReactions,
      Button,
      Popover,
      PopoverContent,
      PopoverTrigger,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-4 py-12">
        <Bubble align="end">
          <BubbleContent>Run the build script.</BubbleContent>
        </Bubble>
        <Bubble variant="destructive">
          <BubbleContent>Failed to run the command.</BubbleContent>
          <BubbleReactions>
            <Popover>
              <PopoverTrigger as-child>
                <Button variant="ghost" size="icon-sm" aria-label="Show error details" class="aria-expanded:text-destructive rounded-full">
                  <InfoIcon />
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                <div class="flex flex-col gap-1 text-sm">
                  <div class="text-sm font-medium">
                    Command failed with exit code 1
                  </div>
                  <div class="text-sm text-muted-foreground">
                    ENOENT: no such file or directory, open pnpm-lock.yaml
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </BubbleReactions>
        </Bubble>
      </div>`,
  }),
};
