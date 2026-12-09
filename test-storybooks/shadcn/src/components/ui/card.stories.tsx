import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"

import preview from "#.storybook/preview"

/** Displays a card with header, content, and footer. */
const meta = preview.meta({ title: "Components/Card", component: Card })

export const Demo = meta.story(() => (
  <Card className="w-full max-w-sm">
    <CardHeader>
      <CardTitle>Login to your account</CardTitle>
      <CardDescription>
        Enter your email below to login to your account
      </CardDescription>
      <CardAction>
        <Button variant="link">Sign Up</Button>
      </CardAction>
    </CardHeader>
    <CardContent>
      <form>
        <div className="flex flex-col gap-6">
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="m@example.com"
              required
            />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center">
              <Label htmlFor="password">Password</Label>
              <a
                href="#"
                className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
              >
                Forgot your password?
              </a>
            </div>
            <Input id="password" type="password" required />
          </div>
        </div>
      </form>
    </CardContent>
    <CardFooter className="flex-col gap-2">
      <Button type="submit" className="w-full">
        Login
      </Button>
      <Button variant="outline" className="w-full">
        Login with Google
      </Button>
    </CardFooter>
  </Card>
))

/** Use the `size="sm"` prop to set the size of the card to small. The small size variant uses smaller spacing. */
export const Small = meta.story(() => (
  <Card size="sm" className="mx-auto w-full max-w-xs">
    <CardHeader>
      <CardTitle>Scheduled reports</CardTitle>
      <CardDescription>
        Weekly snapshots. No more manual exports.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ul className="grid gap-2 py-2 text-sm">
        <li className="flex gap-2">
          <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Choose a schedule (daily, or weekly).</span>
        </li>
        <li className="flex gap-2">
          <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Send to channels or specific teammates.</span>
        </li>
        <li className="flex gap-2">
          <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Include charts, tables, and key metrics.</span>
        </li>
      </ul>
    </CardContent>
    <CardFooter className="flex-col gap-2">
      <Button size="sm" className="w-full">
        Set up scheduled reports
      </Button>
      <Button variant="outline" size="sm" className="w-full">
        See what&apos;s new
      </Button>
    </CardFooter>
  </Card>
))

/** In addition to the `size` prop, you can use the `--card-spacing` CSS variable to control the spacing between sections and the inset of card parts. */
export const Spacing = meta.story(() => {
  const [spacing, setSpacing] = useState("[--card-spacing:--spacing(4)]")

  return (
    <div className="mx-auto grid w-full max-w-sm gap-4">
      <ToggleGroup
        value={[spacing]}
        onValueChange={(value) => {
          if (value[0]) {
            setSpacing(value[0])
          }
        }}
        variant="outline"
        size="sm"
        className="justify-center"
      >
        <ToggleGroupItem value="[--card-spacing:--spacing(4)]">
          16px
        </ToggleGroupItem>
        <ToggleGroupItem value="[--card-spacing:--spacing(5)]">
          20px
        </ToggleGroupItem>
        <ToggleGroupItem value="[--card-spacing:--spacing(6)]">
          24px
        </ToggleGroupItem>
        <ToggleGroupItem value="[--card-spacing:--spacing(8)]">
          32px
        </ToggleGroupItem>
      </ToggleGroup>
      <Card className={spacing}>
        <CardHeader>
          <CardTitle>Login to your account</CardTitle>
          <CardDescription>
            Enter your email below to login to your account
          </CardDescription>
          <CardAction>
            <Button variant="link">Sign Up</Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <form>
            <div className="flex flex-col gap-6">
              <div className="grid gap-2">
                <Label htmlFor="email-spacing">Email</Label>
                <Input
                  id="email-spacing"
                  type="email"
                  placeholder="m@example.com"
                  required
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-center">
                  <Label htmlFor="password-spacing">Password</Label>
                  <a
                    href="#"
                    className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                  >
                    Forgot your password?
                  </a>
                </div>
                <Input id="password-spacing" type="password" required />
              </div>
            </div>
          </form>
        </CardContent>
        <CardFooter className="flex-col gap-2">
          <Button type="submit" className="w-full">
            Login
          </Button>
          <Button variant="outline" className="w-full">
            Login with Google
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
})

/** Use negative margins with `-mx-(--card-spacing)` to make content go edge to edge while keeping it aligned with the card inset. When the edge-to-edge content sits above a footer, use `-mb-(--card-spacing)` on `CardContent` to remove the section gap. */
export const EdgeToEdge = meta.story(() => (
  <Card className="mx-auto w-full max-w-sm">
    <CardHeader>
      <CardTitle>Terms of Service</CardTitle>
      <CardDescription>
        Review the terms before accepting the agreement.
      </CardDescription>
    </CardHeader>
    <CardContent className="-mb-(--card-spacing)">
      <div className="-mx-(--card-spacing) max-h-48 space-y-4 overflow-y-scroll border-t bg-muted/50 px-(--card-spacing) py-4 text-sm leading-relaxed">
        <p>
          These terms govern your use of the workspace, including access to
          shared documents, project files, and collaboration tools.
        </p>
        <p>
          You are responsible for the content you upload and for ensuring that
          your team has the appropriate permissions to view or edit it.
        </p>
        <p>
          We may update features or limits as the service evolves. When those
          changes materially affect your workflow, we will notify your workspace
          administrators.
        </p>
        <p>
          By continuing, you agree to keep your account credentials secure and
          to follow your organization&apos;s acceptable use policies.
        </p>
      </div>
    </CardContent>
    <CardFooter className="justify-end gap-2">
      <Button variant="outline">Decline</Button>
      <Button>Accept</Button>
    </CardFooter>
  </Card>
))

/** Add an image before the card header to create a card with an image. */
export const CardImage = meta.story(() => (
  <Card className="relative mx-auto w-full max-w-sm pt-0">
    <div className="absolute inset-0 z-30 aspect-video bg-black/35" />
    <img
      src="https://avatar.vercel.sh/shadcn1"
      alt="Event cover"
      className="relative z-20 aspect-video w-full object-cover brightness-60 grayscale dark:brightness-40"
    />
    <CardHeader>
      <CardAction>
        <Badge variant="secondary">Featured</Badge>
      </CardAction>
      <CardTitle>Design systems meetup</CardTitle>
      <CardDescription>
        A practical talk on component APIs, accessibility, and shipping faster.
      </CardDescription>
    </CardHeader>
    <CardFooter>
      <Button className="w-full">View Event</Button>
    </CardFooter>
  </Card>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Card className="w-full max-w-sm" dir="rtl">
    <CardHeader>
      <CardTitle>تسجيل الدخول إلى حسابك</CardTitle>
      <CardDescription>
        أدخل بريدك الإلكتروني أدناه لتسجيل الدخول إلى حسابك
      </CardDescription>
      <CardAction>
        <Button variant="link">إنشاء حساب</Button>
      </CardAction>
    </CardHeader>
    <CardContent>
      <form>
        <div className="flex flex-col gap-6">
          <div className="grid gap-2">
            <Label htmlFor="email-rtl">البريد الإلكتروني</Label>
            <Input
              id="email-rtl"
              type="email"
              placeholder="m@example.com"
              required
            />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center">
              <Label htmlFor="password-rtl">كلمة المرور</Label>
              <a
                href="#"
                className="ms-auto inline-block text-sm underline-offset-4 hover:underline"
              >
                نسيت كلمة المرور؟
              </a>
            </div>
            <Input id="password-rtl" type="password" required />
          </div>
        </div>
      </form>
    </CardContent>
    <CardFooter className="flex-col gap-2">
      <Button type="submit" className="w-full">
        تسجيل الدخول
      </Button>
      <Button variant="outline" className="w-full">
        تسجيل الدخول باستخدام Google
      </Button>
    </CardFooter>
  </Card>
))
