import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsUpDown,
  FileIcon,
  FolderIcon,
  MaximizeIcon,
  MinimizeIcon,
} from "lucide-react"
import { useState } from "react"

import preview from "#.storybook/preview"

/** An interactive component which expands/collapses a panel. */
const meta = preview.meta({
  title: "Components/Collapsible",
  component: Collapsible,
})

export const Demo = meta.story(() => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="flex w-[350px] flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-4 px-4">
        <h4 className="text-sm font-semibold">Order #4189</h4>
        <CollapsibleTrigger
          render={<Button variant="ghost" size="icon" className="size-8" />}
        >
          <ChevronsUpDown />
          <span className="sr-only">Toggle details</span>
        </CollapsibleTrigger>
      </div>
      <div className="flex items-center justify-between rounded-md border px-4 py-2 text-sm">
        <span className="text-muted-foreground">Status</span>
        <span className="font-medium">Shipped</span>
      </div>
      <CollapsibleContent className="flex flex-col gap-2">
        <div className="rounded-md border px-4 py-2 text-sm">
          <p className="font-medium">Shipping address</p>
          <p className="text-muted-foreground">100 Market St, San Francisco</p>
        </div>
        <div className="rounded-md border px-4 py-2 text-sm">
          <p className="font-medium">Items</p>
          <p className="text-muted-foreground">2x Studio Headphones</p>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
})

export const Basic = meta.story(() => (
  <Card className="mx-auto w-full max-w-sm">
    <CardContent>
      <Collapsible className="rounded-md data-open:bg-muted">
        <CollapsibleTrigger
          render={<Button variant="ghost" className="w-full" />}
        >
          Product details
          <ChevronDownIcon className="ml-auto group-data-panel-open/button:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col items-start gap-2 p-2.5 pt-0 text-sm">
          <div>
            This panel can be expanded or collapsed to reveal additional
            content.
          </div>
          <Button size="xs">Learn More</Button>
        </CollapsibleContent>
      </Collapsible>
    </CardContent>
  </Card>
))

/** Use a trigger button to reveal additional settings. */
export const Settings = meta.story(() => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Card className="mx-auto w-full max-w-xs" size="sm">
      <CardHeader>
        <CardTitle>Radius</CardTitle>
        <CardDescription>Set the corner radius of the element.</CardDescription>
      </CardHeader>
      <CardContent>
        <Collapsible
          open={isOpen}
          onOpenChange={setIsOpen}
          className="flex items-start gap-2"
        >
          <FieldGroup className="grid w-full grid-cols-2 gap-2">
            <Field>
              <FieldLabel htmlFor="radius-x" className="sr-only">
                Radius X
              </FieldLabel>
              <Input id="radius" placeholder="0" defaultValue={0} />
            </Field>
            <Field>
              <FieldLabel htmlFor="radius-y" className="sr-only">
                Radius Y
              </FieldLabel>
              <Input id="radius" placeholder="0" defaultValue={0} />
            </Field>
            <CollapsibleContent className="col-span-full grid grid-cols-subgrid gap-2">
              <Field>
                <FieldLabel htmlFor="radius-x" className="sr-only">
                  Radius X
                </FieldLabel>
                <Input id="radius" placeholder="0" defaultValue={0} />
              </Field>
              <Field>
                <FieldLabel htmlFor="radius-y" className="sr-only">
                  Radius Y
                </FieldLabel>
                <Input id="radius" placeholder="0" defaultValue={0} />
              </Field>
            </CollapsibleContent>
          </FieldGroup>
          <CollapsibleTrigger render={<Button variant="outline" size="icon" />}>
            {isOpen ? <MinimizeIcon /> : <MaximizeIcon />}
          </CollapsibleTrigger>
        </Collapsible>
      </CardContent>
    </Card>
  )
})

/** Use nested collapsibles to build a file tree. In a conversation, this is the [File Tree](/docs/ai-elements/base/file-tree) pattern. */
export const FileTree = meta.story(() => (
  <Card className="mx-auto w-full max-w-[16rem] gap-2" size="sm">
    <CardHeader>
      <Tabs defaultValue="explorer">
        <TabsList className="w-full">
          <TabsTrigger value="explorer">Explorer</TabsTrigger>
          <TabsTrigger value="settings">Outline</TabsTrigger>
        </TabsList>
      </Tabs>
    </CardHeader>
    <CardContent>
      <div className="flex flex-col gap-1">
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
            <FolderIcon />
            components
          </CollapsibleTrigger>
          <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
            <div className="flex flex-col gap-1">
              <Collapsible>
                <CollapsibleTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
                    />
                  }
                >
                  <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
                  <FolderIcon />
                  ui
                </CollapsibleTrigger>
                <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
                  <div className="flex flex-col gap-1">
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>button.tsx</span>
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>card.tsx</span>
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>dialog.tsx</span>
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>input.tsx</span>
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>select.tsx</span>
                    </Button>
                    <Button
                      variant="link"
                      size="sm"
                      className="w-full justify-start gap-2 text-foreground"
                    >
                      <FileIcon />
                      <span>table.tsx</span>
                    </Button>
                  </div>
                </CollapsibleContent>
              </Collapsible>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>login-form.tsx</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>register-form.tsx</span>
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
            <FolderIcon />
            lib
          </CollapsibleTrigger>
          <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
            <div className="flex flex-col gap-1">
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>utils.ts</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>cn.ts</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>api.ts</span>
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
            <FolderIcon />
            hooks
          </CollapsibleTrigger>
          <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
            <div className="flex flex-col gap-1">
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>use-media-query.ts</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>use-debounce.ts</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>use-local-storage.ts</span>
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
            <FolderIcon />
            types
          </CollapsibleTrigger>
          <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
            <div className="flex flex-col gap-1">
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>index.d.ts</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>api.d.ts</span>
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <Collapsible>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
            <FolderIcon />
            public
          </CollapsibleTrigger>
          <CollapsibleContent className="style-lyra:ml-4 mt-1 ml-5">
            <div className="flex flex-col gap-1">
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>favicon.ico</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>logo.svg</span>
              </Button>
              <Button
                variant="link"
                size="sm"
                className="w-full justify-start gap-2 text-foreground"
              >
                <FileIcon />
                <span>images</span>
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>app.tsx</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>layout.tsx</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>globals.css</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>package.json</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>tsconfig.json</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>README.md</span>
        </Button>
        <Button
          variant="link"
          size="sm"
          className="w-full justify-start gap-2 text-foreground"
        >
          <FileIcon />
          <span>.gitignore</span>
        </Button>
      </div>
    </CardContent>
  </Card>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="flex w-[350px] flex-col gap-2"
      dir="rtl"
    >
      <div className="flex items-center justify-between gap-4 px-4">
        <h4 className="text-sm font-semibold">الطلب #4189</h4>
        <CollapsibleTrigger
          render={<Button variant="ghost" size="icon" className="size-8" />}
        >
          <ChevronsUpDown />
          <span className="sr-only">Toggle details</span>
        </CollapsibleTrigger>
      </div>
      <div className="flex items-center justify-between rounded-md border px-4 py-2 text-sm">
        <span className="text-muted-foreground">الحالة</span>
        <span className="font-medium">تم الشحن</span>
      </div>
      <CollapsibleContent className="flex flex-col gap-2">
        <div className="rounded-md border px-4 py-2 text-sm">
          <p className="font-medium">عنوان الشحن</p>
          <p className="text-muted-foreground">100 Market St, San Francisco</p>
        </div>
        <div className="rounded-md border px-4 py-2 text-sm">
          <p className="font-medium">العناصر</p>
          <p className="text-muted-foreground">2x سماعات الاستوديو</p>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
})
