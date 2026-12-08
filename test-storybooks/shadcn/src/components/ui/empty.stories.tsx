import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { IconBell, IconCloud, IconFolderCode } from "@tabler/icons-react"
import {
  ArrowUpRightIcon,
  PlusIcon,
  RefreshCcwIcon,
  SearchIcon,
} from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Empty", component: Empty })

export const Demo = meta.story(() => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconFolderCode />
      </EmptyMedia>
      <EmptyTitle>No Projects Yet</EmptyTitle>
      <EmptyDescription>
        You haven&apos;t created any projects yet. Get started by creating your
        first project.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent className="flex-row justify-center gap-2">
      <Button>Create Project</Button>
      <Button variant="outline">Import Project</Button>
    </EmptyContent>
    <Button
      variant="link"
      render={<a href="#" />}
      className="text-muted-foreground"
      size="sm"
      nativeButton={false}
    >
      Learn More <ArrowUpRightIcon />
    </Button>
  </Empty>
))

/** A dashed border around the empty state is a class. */
export const Outline = meta.story(() => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconCloud />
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
  </Empty>
))

/** A background is a `bg-*` class. */
export const Background = meta.story(() => (
  <Empty className="h-full bg-muted/30">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconBell />
      </EmptyMedia>
      <EmptyTitle>No Notifications</EmptyTitle>
      <EmptyDescription className="max-w-xs text-pretty">
        You&apos;re all caught up. New notifications will appear here.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button variant="outline">
        <RefreshCcwIcon data-icon="inline-start" />
        Refresh
      </Button>
    </EmptyContent>
  </Empty>
))

/** An avatar as the media. */
export const EmptyAvatar = meta.story(() => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="default">
        <Avatar className="size-12">
          <AvatarImage
            src="https://github.com/shadcn.png"
            className="grayscale"
          />
          <AvatarFallback>LR</AvatarFallback>
        </Avatar>
      </EmptyMedia>
      <EmptyTitle>User Offline</EmptyTitle>
      <EmptyDescription>
        This user is currently offline. You can leave a message to notify them
        or try again later.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button size="sm">Leave Message</Button>
    </EmptyContent>
  </Empty>
))

/** A group of avatars as the media. */
export const AvatarGroup = meta.story(() => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia>
        <div className="flex -space-x-2 *:data-[slot=avatar]:size-12 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background *:data-[slot=avatar]:grayscale">
          <Avatar>
            <AvatarImage src="https://github.com/shadcn.png" alt="@shadcn" />
            <AvatarFallback>CN</AvatarFallback>
          </Avatar>
          <Avatar>
            <AvatarImage
              src="https://github.com/maxleiter.png"
              alt="@maxleiter"
            />
            <AvatarFallback>LR</AvatarFallback>
          </Avatar>
          <Avatar>
            <AvatarImage
              src="https://github.com/evilrabbit.png"
              alt="@evilrabbit"
            />
            <AvatarFallback>ER</AvatarFallback>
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
        <PlusIcon />
        Invite Members
      </Button>
    </EmptyContent>
  </Empty>
))

/** A search field in the content. */
export const EmptyInputGroup = meta.story(() => (
  <Empty>
    <EmptyHeader>
      <EmptyTitle>404 - Not Found</EmptyTitle>
      <EmptyDescription>
        The page you&apos;re looking for doesn&apos;t exist. Try searching for
        what you need below.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <InputGroup className="sm:w-3/4">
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
  </Empty>
))

export const Rtl = meta.story(() => (
  <Empty dir="rtl" lang="ar">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconFolderCode />
      </EmptyMedia>
      <EmptyTitle>لا توجد مشاريع بعد</EmptyTitle>
      <EmptyDescription>
        لم تقم بإنشاء أي مشاريع بعد. ابدأ بإنشاء مشروعك الأول.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent className="flex-row justify-center gap-2">
      <Button>إنشاء مشروع</Button>
      <Button variant="outline">استيراد مشروع</Button>
    </EmptyContent>
    <Button
      variant="link"
      render={<a href="#" />}
      className="text-muted-foreground"
      size="sm"
      nativeButton={false}
    >
      تعرف على المزيد{" "}
      <ArrowUpRightIcon className="rtl:rotate-270" data-icon="inline-end" />
    </Button>
  </Empty>
))
