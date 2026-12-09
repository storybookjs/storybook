import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { CopyIcon, RefreshCcwIcon, ThumbsDownIcon, ThumbsUpIcon } from '@lucide/vue';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Bubble, BubbleContent, BubbleGroup, BubbleReactions } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Marker, MarkerContent } from '@/components/ui/marker';
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from '@/components/ui/message';

/**
 * Displays a message in a conversation, with optional avatar, header, footer, and alignment.
 *
 * The `Message` component lays out a single message in a conversation. It handles the avatar, alignment, header, and footer around the message surface.
 *
 * For AI apps, you can render reasoning steps, tool calls and assistant messages using the `Message` component.
 */
const meta = {
  title: 'Components/Message',
  component: Message,
} satisfies Meta<typeof Message>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Avatar,
      AvatarFallback,
      AvatarImage,
      Bubble,
      BubbleContent,
      BubbleGroup,
      BubbleReactions,
      Marker,
      MarkerContent,
      Message,
      MessageAvatar,
      MessageContent,
      MessageFooter,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-6 py-12">
        <Message align="end">
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/10.png" alt="@me" />
              <AvatarFallback>ME</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <Bubble>
              <BubbleContent>Deploying to prod real quick.</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message>
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/02.png" alt="@rabbit" />
              <AvatarFallback>R</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <Bubble variant="muted">
              <BubbleContent>It&apos;s 4:55 PM. On a Friday.</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message align="end">
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/10.png" alt="@me" />
              <AvatarFallback>ME</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <Bubble>
              <BubbleContent>It&apos;s a one-line change.</BubbleContent>
            </Bubble>
            <MessageFooter>Delivered</MessageFooter>
          </MessageContent>
        </Message>
        <Message>
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/02.png" alt="@rabbit" />
              <AvatarFallback>R</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <BubbleGroup>
              <Bubble variant="muted">
                <BubbleContent>
                  It&apos;s always a one-line change 😭.
                </BubbleContent>
              </Bubble>
              <Bubble variant="muted">
                <BubbleContent>Alright, let me take a look.</BubbleContent>
                <BubbleReactions aria-label="Reactions: thumbs up">
                  <span>👍</span>
                </BubbleReactions>
              </Bubble>
            </BubbleGroup>
          </MessageContent>
        </Message>
        <Marker role="status">
          <MarkerContent class="shimmer">
            <span class="font-medium">Oliver</span> is typing...
          </MarkerContent>
        </Marker>
      </div>`,
  }),
};

/**
 * Use `MessageAvatar` to render an avatar next to the message. Set `align="end"` on the message to align the avatar to the end of the message.
 *
 * | align   | Description                                         |
 * | ------- | --------------------------------------------------- |
 * | `start` | Align the message to the start of the conversation. |
 * | `end`   | Align the message to the end of the conversation.   |
 */
export const AvatarExample: Story = {
  name: 'Avatar',
  render: () => ({
    components: {
      Avatar,
      AvatarFallback,
      AvatarImage,
      Bubble,
      BubbleContent,
      BubbleGroup,
      Message,
      MessageAvatar,
      MessageContent,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-6 py-12">
        <Message>
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/03.png" alt="@avatar" />
              <AvatarFallback>R</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <Bubble variant="muted">
              <BubbleContent>
                The build failed during dependency installation.
              </BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message align="end">
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/10.png" alt="@avatar" />
              <AvatarFallback>R</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <Bubble>
              <BubbleContent>Can you share the exact error?</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message>
          <MessageAvatar>
            <Avatar>
              <AvatarImage src="/avatars/03.png" alt="@avatar" />
              <AvatarFallback>R</AvatarFallback>
            </Avatar>
          </MessageAvatar>
          <MessageContent>
            <BubbleGroup>
              <Bubble variant="muted">
                <BubbleContent>Here&apos;s the error from the logs</BubbleContent>
              </Bubble>
              <Bubble variant="muted">
                <BubbleContent>
                  Something went wrong with the build. The libraries are not
                  installed correctly. Try running the build again.
                </BubbleContent>
              </Bubble>
            </BubbleGroup>
          </MessageContent>
        </Message>
      </div>`,
  }),
};

/**
 * Use `MessageGroup` to stack consecutive messages from the same sender. Render an empty `MessageAvatar` on the earlier messages to keep them aligned with the avatar on the last one.
 */
export const Group: Story = {
  render: () => ({
    components: {
      Avatar,
      AvatarFallback,
      AvatarImage,
      Bubble,
      BubbleContent,
      Message,
      MessageAvatar,
      MessageContent,
      MessageGroup,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-6 py-12">
        <MessageGroup>
          <Message>
            <MessageAvatar />
            <MessageContent>
              <Bubble variant="muted">
                <BubbleContent>I checked the registry addresses.</BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
          <Message>
            <MessageAvatar>
              <Avatar>
                <AvatarImage src="/avatars/02.png" alt="@avatar" />
                <AvatarFallback>CN</AvatarFallback>
              </Avatar>
            </MessageAvatar>
            <MessageContent>
              <Bubble variant="muted">
                <BubbleContent>
                  The component and example JSON now live under the UI registry.
                </BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
        </MessageGroup>
      </div>`,
  }),
};

/**
 * Use `MessageHeader` for a sender name and `MessageFooter` for metadata such as a delivery or read status.
 */
export const HeaderAndFooter: Story = {
  name: 'Header and Footer',
  render: () => ({
    components: { Bubble, BubbleContent, Message, MessageContent, MessageFooter, MessageHeader },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Message>
          <MessageContent>
            <MessageHeader>Olivia</MessageHeader>
            <Bubble variant="muted">
              <BubbleContent>I already checked the logs.</BubbleContent>
            </Bubble>
          </MessageContent>
        </Message>
        <Message align="end">
          <MessageContent>
            <Bubble>
              <BubbleContent>
                Send the report to the team. Ping @shadcn if you need help.
              </BubbleContent>
            </Bubble>
            <MessageFooter>
              <div>
                Read <span class="font-normal">Yesterday</span>
              </div>
            </MessageFooter>
          </MessageContent>
        </Message>
      </div>`,
  }),
};

/**
 * Place message-level actions in `MessageFooter`, such as copy, retry, or feedback buttons.
 */
export const Actions: Story = {
  render: () => ({
    components: {
      CopyIcon,
      RefreshCcwIcon,
      ThumbsDownIcon,
      ThumbsUpIcon,
      Bubble,
      BubbleContent,
      Button,
      Message,
      MessageContent,
      MessageFooter,
    },
    template: `
      <div class="flex w-full max-w-sm flex-col gap-8 py-12">
        <Message>
          <MessageContent>
            <Bubble variant="muted">
              <BubbleContent>
                The install failure is coming from the workspace package.
              </BubbleContent>
            </Bubble>
            <MessageFooter>
              <Button variant="ghost" size="icon" aria-label="Copy" title="Copy">
                <CopyIcon />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Like" title="Like">
                <ThumbsUpIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dislike"
                title="Dislike"
              >
                <ThumbsDownIcon />
              </Button>
            </MessageFooter>
          </MessageContent>
        </Message>
        <Message align="end">
          <MessageContent>
            <Bubble>
              <BubbleContent>Okay drop me a link. Taking a look...</BubbleContent>
            </Bubble>
            <MessageFooter class="gap-2">
              <span class="font-normal text-destructive">Failed to send</span>
              <Button
                variant="ghost"
                size="icon-sm"
                title="Retry"
                aria-label="Retry"
              >
                <RefreshCcwIcon />
              </Button>
            </MessageFooter>
          </MessageContent>
        </Message>
      </div>`,
  }),
};
