import type { Meta, StoryObj } from '@storybook/vue3-vite';
import {
  ArrowUpRightIcon,
  Bell,
  Cloud,
  FolderCode,
  Plus,
  RefreshCcw,
  SearchIcon,
} from '@lucide/vue';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';

/** Use the Empty component to display an empty state. */
const meta = {
  title: 'Components/Empty',
  component: Empty,
} satisfies Meta<typeof Empty>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      ArrowUpRightIcon,
      FolderCode,
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
    },
    template: `
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderCode />
          </EmptyMedia>
          <EmptyTitle>No Projects Yet</EmptyTitle>
          <EmptyDescription>
            You haven't created any projects yet. Get started by creating your first
            project.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div class="flex gap-2">
            <Button>Create Project</Button>
            <Button variant="outline">
              Import Project
            </Button>
          </div>
        </EmptyContent>
        <Button variant="link" as-child class="text-muted-foreground" size="sm">
          <a href="#">
            Learn More <ArrowUpRightIcon />
          </a>
        </Button>
      </Empty>`,
  }),
};

/**
 * Use the `border` utility class to create an outline empty state.
 */
export const Outline: Story = {
  render: () => ({
    components: {
      Cloud,
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
    },
    template: `
      <Empty class="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Cloud />
          </EmptyMedia>
          <EmptyTitle>Cloud Storage Empty</EmptyTitle>
          <EmptyDescription>
            Upload files to your cloud storage to access them anywhere.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm">
            Upload Files
          </Button>
        </EmptyContent>
      </Empty>`,
  }),
};

/**
 * Use the `bg-*` and `bg-gradient-*` utilities to add a background to the empty state.
 */
export const Background: Story = {
  render: () => ({
    components: {
      Bell,
      RefreshCcw,
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
    },
    template: `
      <Empty class="from-muted/50 to-background h-full bg-gradient-to-b from-30%">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Bell />
          </EmptyMedia>
          <EmptyTitle>No Notifications</EmptyTitle>
          <EmptyDescription>
            You're all caught up. New notifications will appear here.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm">
            <RefreshCcw />
            Refresh
          </Button>
        </EmptyContent>
      </Empty>`,
  }),
};

/**
 * Use the `EmptyMedia` component to display an avatar in the empty state.
 */
export const AvatarExample: Story = {
  name: 'Avatar',
  render: () => ({
    components: {
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
    },
    template: `
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="default">
            <Avatar class="size-12">
              <AvatarImage
                src="https://github.com/zernonia.png"
                class="grayscale"
              />
              <AvatarFallback>ZN</AvatarFallback>
            </Avatar>
          </EmptyMedia>
          <EmptyTitle>User Offline</EmptyTitle>
          <EmptyDescription>
            This user is currently offline. You can leave a message to notify them
            or try again later.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm">
            Leave Message
          </Button>
        </EmptyContent>
      </Empty>`,
  }),
};

/**
 * Use the `EmptyMedia` component to display an avatar group in the empty state.
 */
export const AvatarGroup: Story = {
  render: () => ({
    components: {
      Plus,
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
    },
    template: `
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="default">
            <div class="*:ring-background flex -space-x-2 *:size-12 *:ring-2 *:grayscale">
              <Avatar>
                <AvatarImage
                  src="https://github.com/ace-of-aces.png"
                  alt="@ace-of-aces"
                />
                <AvatarFallback>AA</AvatarFallback>
              </Avatar>
              <Avatar>
                <AvatarImage
                  src="https://github.com/sadeghbarati.png"
                  alt="@sadeghbarati"
                />
                <AvatarFallback>SB</AvatarFallback>
              </Avatar>
              <Avatar>
                <AvatarImage
                  src="https://github.com/zernonia.png"
                  alt="@zernonia"
                />
                <AvatarFallback>ZN</AvatarFallback>
              </Avatar>
            </div>
          </EmptyMedia>
          <EmptyTitle>No Team Members</EmptyTitle>
          <EmptyDescription>
            Invite your team to collaborate on this project.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm">
            <Plus />
            Invite Members
          </Button>
        </EmptyContent>
      </Empty>`,
  }),
};

/**
 * You can add an `InputGroup` component to the `EmptyContent` component.
 */
export const InputGroupExample: Story = {
  name: 'InputGroup',
  render: () => ({
    components: {
      SearchIcon,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyTitle,
      InputGroup,
      InputGroupAddon,
      InputGroupInput,
      Kbd,
    },
    template: `
      <Empty>
        <EmptyHeader>
          <EmptyTitle>404 - Not Found</EmptyTitle>
          <EmptyDescription>
            The page you're looking for doesn't exist. Try searching for what you
            need below.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <InputGroup class="sm:w-3/4">
            <InputGroupInput placeholder="Try searching for pages..." />
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <Kbd>/</Kbd>
            </InputGroupAddon>
          </InputGroup>
          <EmptyDescription>
            Need help? <a href="#">Contact support</a>
          </EmptyDescription>
        </EmptyContent>
      </Empty>`,
  }),
};
