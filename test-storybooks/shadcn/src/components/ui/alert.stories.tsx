import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  InfoIcon,
} from "lucide-react"

import preview from "#.storybook/preview"

/** Displays a callout for user attention. */
const meta = preview.meta({ title: "Components/Alert", component: Alert })

export const Demo = meta.story(() => (
  <div className="grid w-full max-w-md items-start gap-4">
    <Alert>
      <CheckCircle2Icon />
      <AlertTitle>Payment successful</AlertTitle>
      <AlertDescription>
        Your payment of $29.99 has been processed. A receipt has been sent to
        your email address.
      </AlertDescription>
    </Alert>
    <Alert>
      <InfoIcon />
      <AlertTitle>New feature available</AlertTitle>
      <AlertDescription>
        We&apos;ve added dark mode support. You can enable it in your account
        settings.
      </AlertDescription>
    </Alert>
  </div>
))

/** A basic alert with an icon, title and description. */
export const Basic = meta.story(() => (
  <Alert className="max-w-md">
    <CheckCircle2Icon />
    <AlertTitle>Account updated successfully</AlertTitle>
    <AlertDescription>
      Your profile information has been saved. Changes will be reflected
      immediately.
    </AlertDescription>
  </Alert>
))

/** Use `variant="destructive"` to create a destructive alert. */
export const Destructive = meta.story(() => (
  <Alert variant="destructive" className="max-w-md">
    <AlertCircleIcon />
    <AlertTitle>Payment failed</AlertTitle>
    <AlertDescription>
      Your payment could not be processed. Please check your payment method and
      try again.
    </AlertDescription>
  </Alert>
))

/** Use `AlertAction` to add a button or other action element to the alert. */
export const Action = meta.story(() => (
  <Alert className="max-w-md">
    <AlertTitle>Dark mode is now available</AlertTitle>
    <AlertDescription>
      Enable it under your profile settings to get started.
    </AlertDescription>
    <AlertAction>
      <Button size="xs" variant="default">
        Enable
      </Button>
    </AlertAction>
  </Alert>
))

/** You can customize the alert colors by adding custom classes such as `bg-amber-50 dark:bg-amber-950` to the `Alert` component. */
export const Colors = meta.story(() => (
  <Alert className="max-w-md border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-50">
    <AlertTriangleIcon />
    <AlertTitle>Your subscription will expire in 3 days.</AlertTitle>
    <AlertDescription>
      Renew now to avoid service interruption or upgrade to a paid plan to
      continue using the service.
    </AlertDescription>
  </Alert>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="grid w-full max-w-md items-start gap-4" dir="rtl">
    <Alert>
      <CheckCircle2Icon />
      <AlertTitle>تم الدفع بنجاح</AlertTitle>
      <AlertDescription>
        تمت معالجة دفعتك البالغة 29.99 دولارًا. تم إرسال إيصال إلى عنوان بريدك
        الإلكتروني.
      </AlertDescription>
    </Alert>
    <Alert>
      <InfoIcon />
      <AlertTitle>ميزة جديدة متاحة</AlertTitle>
      <AlertDescription>
        لقد أضفنا دعم الوضع الداكن. يمكنك تفعيله في إعدادات حسابك.
      </AlertDescription>
    </Alert>
  </div>
))
