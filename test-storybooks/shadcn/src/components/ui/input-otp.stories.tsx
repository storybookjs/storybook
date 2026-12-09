import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp"
import { REGEXP_ONLY_DIGITS, REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"
import { RefreshCwIcon } from "lucide-react"
import * as React from "react"

import preview from "#.storybook/preview"

/** Accessible one-time password component with copy-paste functionality. */
const meta = preview.meta({
  title: "Components/Input OTP",
  component: InputOTP,
})

export const Demo = meta.story(() => (
  <InputOTP maxLength={6} defaultValue="123456">
    <InputOTPGroup>
      <InputOTPSlot index={0} />
      <InputOTPSlot index={1} />
      <InputOTPSlot index={2} />
      <InputOTPSlot index={3} />
      <InputOTPSlot index={4} />
      <InputOTPSlot index={5} />
    </InputOTPGroup>
  </InputOTP>
))

/**
 * Use the `pattern` prop to define a custom pattern for the OTP input.
 *
 * ```tsx showLineNumbers {1,5}
 * import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"
 *
 * ;<InputOTP maxLength={6} pattern={REGEXP_ONLY_DIGITS_AND_CHARS}>
 *   ...
 * </InputOTP>
 * ```
 */
export const Pattern = meta.story(() => (
  <Field className="w-fit">
    <FieldLabel htmlFor="digits-only">Digits Only</FieldLabel>
    <InputOTP id="digits-only" maxLength={6} pattern={REGEXP_ONLY_DIGITS}>
      <InputOTPGroup>
        <InputOTPSlot index={0} />
        <InputOTPSlot index={1} />
        <InputOTPSlot index={2} />
        <InputOTPSlot index={3} />
        <InputOTPSlot index={4} />
        <InputOTPSlot index={5} />
      </InputOTPGroup>
    </InputOTP>
  </Field>
))

/** Use the `<InputOTPSeparator />` component to add a separator between input groups. */
export const Separator = meta.story(() => (
  <InputOTP maxLength={6}>
    <InputOTPGroup>
      <InputOTPSlot index={0} />
      <InputOTPSlot index={1} />
    </InputOTPGroup>
    <InputOTPSeparator />
    <InputOTPGroup>
      <InputOTPSlot index={2} />
      <InputOTPSlot index={3} />
    </InputOTPGroup>
    <InputOTPSeparator />
    <InputOTPGroup>
      <InputOTPSlot index={4} />
      <InputOTPSlot index={5} />
    </InputOTPGroup>
  </InputOTP>
))

/** Use the `disabled` prop to disable the input. */
export const Disabled = meta.story(() => (
  <InputOTP id="disabled" maxLength={6} disabled value="123456">
    <InputOTPGroup>
      <InputOTPSlot index={0} />
      <InputOTPSlot index={1} />
      <InputOTPSlot index={2} />
    </InputOTPGroup>
    <InputOTPSeparator />
    <InputOTPGroup>
      <InputOTPSlot index={3} />
      <InputOTPSlot index={4} />
      <InputOTPSlot index={5} />
    </InputOTPGroup>
  </InputOTP>
))

/** Use the `value` and `onChange` props to control the input value. */
export const Controlled = meta.story(() => {
  const [value, setValue] = React.useState("")

  return (
    <div className="space-y-2">
      <InputOTP
        maxLength={6}
        value={value}
        onChange={(value) => setValue(value)}
      >
        <InputOTPGroup>
          <InputOTPSlot index={0} />
          <InputOTPSlot index={1} />
          <InputOTPSlot index={2} />
          <InputOTPSlot index={3} />
          <InputOTPSlot index={4} />
          <InputOTPSlot index={5} />
        </InputOTPGroup>
      </InputOTP>
      <div className="text-center text-sm">
        {value === "" ? (
          <>Enter your one-time password.</>
        ) : (
          <>You entered: {value}</>
        )}
      </div>
    </div>
  )
})

/** Use `aria-invalid` on the slots to show an error state. */
export const Invalid = meta.story(() => {
  const [value, setValue] = React.useState("000000")

  return (
    <InputOTP maxLength={6} value={value} onChange={setValue}>
      <InputOTPGroup>
        <InputOTPSlot index={0} aria-invalid />
        <InputOTPSlot index={1} aria-invalid />
      </InputOTPGroup>
      <InputOTPSeparator />
      <InputOTPGroup>
        <InputOTPSlot index={2} aria-invalid />
        <InputOTPSlot index={3} aria-invalid />
      </InputOTPGroup>
      <InputOTPSeparator />
      <InputOTPGroup>
        <InputOTPSlot index={4} aria-invalid />
        <InputOTPSlot index={5} aria-invalid />
      </InputOTPGroup>
    </InputOTP>
  )
})

/** A common pattern for PIN codes. This uses the `pattern={REGEXP_ONLY_DIGITS}` prop. */
export const FourDigits = meta.story(() => (
  <InputOTP maxLength={4} pattern={REGEXP_ONLY_DIGITS}>
    <InputOTPGroup>
      <InputOTPSlot index={0} />
      <InputOTPSlot index={1} />
      <InputOTPSlot index={2} />
      <InputOTPSlot index={3} />
    </InputOTPGroup>
  </InputOTP>
))

/** Use `REGEXP_ONLY_DIGITS_AND_CHARS` to accept both letters and numbers. */
export const Alphanumeric = meta.story(() => (
  <InputOTP maxLength={6} pattern={REGEXP_ONLY_DIGITS_AND_CHARS}>
    <InputOTPGroup>
      <InputOTPSlot index={0} />
      <InputOTPSlot index={1} />
      <InputOTPSlot index={2} />
    </InputOTPGroup>
    <InputOTPSeparator />
    <InputOTPGroup>
      <InputOTPSlot index={3} />
      <InputOTPSlot index={4} />
      <InputOTPSlot index={5} />
    </InputOTPGroup>
  </InputOTP>
))

export const Form = meta.story(() => (
  <Card className="mx-auto max-w-md">
    <CardHeader>
      <CardTitle>Verify your login</CardTitle>
      <CardDescription>
        Enter the verification code we sent to your email address:{" "}
        <span className="font-medium">m@example.com</span>.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <Field>
        <div className="flex items-center justify-between">
          <FieldLabel htmlFor="otp-verification">Verification code</FieldLabel>
          <Button variant="outline" size="xs">
            <RefreshCwIcon />
            Resend Code
          </Button>
        </div>
        <InputOTP maxLength={6} id="otp-verification" required>
          <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl">
            <InputOTPSlot index={0} />
            <InputOTPSlot index={1} />
            <InputOTPSlot index={2} />
          </InputOTPGroup>
          <InputOTPSeparator className="mx-2" />
          <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl">
            <InputOTPSlot index={3} />
            <InputOTPSlot index={4} />
            <InputOTPSlot index={5} />
          </InputOTPGroup>
        </InputOTP>
        <FieldDescription>
          <a href="#">I no longer have access to this email address.</a>
        </FieldDescription>
      </Field>
    </CardContent>
    <CardFooter>
      <Field>
        <Button type="submit" className="w-full">
          Verify
        </Button>
        <div className="text-sm text-muted-foreground">
          Having trouble signing in?{" "}
          <a
            href="#"
            className="underline underline-offset-4 transition-colors hover:text-primary"
          >
            Contact support
          </a>
        </div>
      </Field>
    </CardFooter>
  </Card>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Field className="mx-auto max-w-xs">
    <FieldLabel htmlFor="input-otp-rtl">رمز التحقق</FieldLabel>
    <InputOTP maxLength={6} defaultValue="123456" dir="rtl" id="input-otp-rtl">
      <InputOTPGroup>
        <InputOTPSlot index={0} />
        <InputOTPSlot index={1} />
        <InputOTPSlot index={2} />
        <InputOTPSlot index={3} />
        <InputOTPSlot index={4} />
        <InputOTPSlot index={5} />
      </InputOTPGroup>
    </InputOTP>
  </Field>
))
