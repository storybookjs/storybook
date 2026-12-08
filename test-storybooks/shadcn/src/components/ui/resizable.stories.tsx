import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Resizable",
  component: ResizableHandle,
})

/** Drag a handle to share the room between the panels; groups nest. */
export const Demo = meta.story(() => (
  <ResizablePanelGroup
    orientation="horizontal"
    className="max-w-sm rounded-lg border"
  >
    <ResizablePanel defaultSize="50%">
      <div className="flex h-[200px] items-center justify-center p-6">
        <span className="font-semibold">One</span>
      </div>
    </ResizablePanel>
    <ResizableHandle withHandle />
    <ResizablePanel defaultSize="50%">
      <ResizablePanelGroup orientation="vertical">
        <ResizablePanel defaultSize="25%">
          <div className="flex h-full items-center justify-center p-6">
            <span className="font-semibold">Two</span>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="75%">
          <div className="flex h-full items-center justify-center p-6">
            <span className="font-semibold">Three</span>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </ResizablePanel>
  </ResizablePanelGroup>
))

export const Vertical = meta.story(() => (
  <ResizablePanelGroup
    orientation="vertical"
    className="min-h-[200px] max-w-sm rounded-lg border"
  >
    <ResizablePanel defaultSize="25%">
      <div className="flex h-full items-center justify-center p-6">
        <span className="font-semibold">Header</span>
      </div>
    </ResizablePanel>
    <ResizableHandle />
    <ResizablePanel defaultSize="75%">
      <div className="flex h-full items-center justify-center p-6">
        <span className="font-semibold">Content</span>
      </div>
    </ResizablePanel>
  </ResizablePanelGroup>
))

/** `withHandle` shows a grip on the handle. */
export const Handle = meta.story(() => (
  <ResizablePanelGroup
    orientation="horizontal"
    className="min-h-[200px] max-w-sm rounded-lg border"
  >
    <ResizablePanel defaultSize="25%">
      <div className="flex h-full items-center justify-center p-6">
        <span className="font-semibold">Sidebar</span>
      </div>
    </ResizablePanel>
    <ResizableHandle withHandle />
    <ResizablePanel defaultSize="75%">
      <div className="flex h-full items-center justify-center p-6">
        <span className="font-semibold">Content</span>
      </div>
    </ResizablePanel>
  </ResizablePanelGroup>
))

export const Rtl = meta.story(() => (
  <ResizablePanelGroup
    dir="rtl"
    lang="ar"
    orientation="horizontal"
    className="max-w-sm rounded-lg border"
  >
    <ResizablePanel defaultSize="50%">
      <div className="flex h-[200px] items-center justify-center p-6">
        <span className="font-semibold">واحد</span>
      </div>
    </ResizablePanel>
    <ResizableHandle withHandle />
    <ResizablePanel defaultSize="50%">
      <ResizablePanelGroup dir="rtl" orientation="vertical">
        <ResizablePanel defaultSize="25%">
          <div className="flex h-full items-center justify-center p-6">
            <span className="font-semibold">اثنان</span>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="75%">
          <div className="flex h-full items-center justify-center p-6">
            <span className="font-semibold">ثلاثة</span>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </ResizablePanel>
  </ResizablePanelGroup>
))
