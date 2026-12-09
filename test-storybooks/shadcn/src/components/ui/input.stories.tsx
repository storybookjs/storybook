import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { InfoIcon } from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Input", component: Input })

export const Demo = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-demo-api-key">API Key</FieldLabel>
    <Input id="input-demo-api-key" type="password" placeholder="sk-..." />
    <FieldDescription>
      Your API key is encrypted and stored securely.
    </FieldDescription>
  </Field>
))

export const Basic = meta.story(() => <Input placeholder="Enter text" />)

/** `Field`, `FieldLabel` and `FieldDescription` give the input a label and a description. */
export const InputField = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-field-username">Username</FieldLabel>
    <Input
      id="input-field-username"
      type="text"
      placeholder="Enter your username"
    />
    <FieldDescription>
      Choose a unique username for your account.
    </FieldDescription>
  </Field>
))

/** A `FieldGroup` stacks several fields into a form. */
export const Fieldgroup = meta.story(() => (
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="fieldgroup-name">Name</FieldLabel>
      <Input id="fieldgroup-name" placeholder="Jordan Lee" />
    </Field>
    <Field>
      <FieldLabel htmlFor="fieldgroup-email">Email</FieldLabel>
      <Input
        id="fieldgroup-email"
        type="email"
        placeholder="name@example.com"
      />
      <FieldDescription>
        We&apos;ll send updates to this address.
      </FieldDescription>
    </Field>
    <Field orientation="horizontal">
      <Button type="reset" variant="outline">
        Reset
      </Button>
      <Button type="submit">Submit</Button>
    </Field>
  </FieldGroup>
))

/** `disabled` disables the input; `data-disabled` on the `Field` styles its label. */
export const Disabled = meta.story(() => (
  <Field data-disabled>
    <FieldLabel htmlFor="input-demo-disabled">Email</FieldLabel>
    <Input id="input-demo-disabled" type="email" placeholder="Email" disabled />
    <FieldDescription>This field is currently disabled.</FieldDescription>
  </Field>
))

/** `aria-invalid` marks the input invalid; `data-invalid` on the `Field` styles the rest. */
export const Invalid = meta.story(() => (
  <Field data-invalid>
    <FieldLabel htmlFor="input-invalid">Invalid Input</FieldLabel>
    <Input id="input-invalid" placeholder="Error" aria-invalid />
    <FieldDescription>This field contains validation errors.</FieldDescription>
  </Field>
))

export const InputFile = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="picture">Picture</FieldLabel>
    <Input id="picture" type="file" />
    <FieldDescription>Select a picture to upload.</FieldDescription>
  </Field>
))

/** A horizontal `Field` puts the input and its button on one line. */
export const Inline = meta.story(() => (
  <Field orientation="horizontal">
    <Input type="search" placeholder="Search..." />
    <Button>Search</Button>
  </Field>
))

export const Grid = meta.story(() => (
  <FieldGroup className="grid max-w-sm grid-cols-2">
    <Field>
      <FieldLabel htmlFor="first-name">First Name</FieldLabel>
      <Input id="first-name" placeholder="Jordan" />
    </Field>
    <Field>
      <FieldLabel htmlFor="last-name">Last Name</FieldLabel>
      <Input id="last-name" placeholder="Lee" />
    </Field>
  </FieldGroup>
))

export const Required = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-required">
      Required Field <span className="text-destructive">*</span>
    </FieldLabel>
    <Input id="input-required" placeholder="This field is required" required />
    <FieldDescription>This field must be filled out.</FieldDescription>
  </Field>
))

export const InputBadge = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-badge">
      Webhook URL{" "}
      <Badge variant="secondary" className="ml-auto">
        Beta
      </Badge>
    </FieldLabel>
    <Input
      id="input-badge"
      type="url"
      placeholder="https://api.example.com/webhook"
    />
  </Field>
))

/** Icons, text or buttons inside the input come from an `InputGroup`. */
export const InputInputGroup = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-group-url">Website URL</FieldLabel>
    <InputGroup>
      <InputGroupInput id="input-group-url" placeholder="example.com" />
      <InputGroupAddon>
        <InputGroupText>https://</InputGroupText>
      </InputGroupAddon>
      <InputGroupAddon align="inline-end">
        <InfoIcon />
      </InputGroupAddon>
    </InputGroup>
  </Field>
))

/** A `ButtonGroup` joins the input to a button. */
export const InputButtonGroup = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-button-group">Search</FieldLabel>
    <ButtonGroup>
      <Input id="input-button-group" placeholder="Type to search..." />
      <Button variant="outline">Search</Button>
    </ButtonGroup>
  </Field>
))

export const Form = meta.story(() => (
  <form className="w-full max-w-sm">
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="form-name">Name</FieldLabel>
        <Input id="form-name" type="text" placeholder="Evil Rabbit" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="form-email">Email</FieldLabel>
        <Input id="form-email" type="email" placeholder="john@example.com" />
        <FieldDescription>
          We&apos;ll never share your email with anyone.
        </FieldDescription>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="form-phone">Phone</FieldLabel>
          <Input id="form-phone" type="tel" placeholder="+1 (555) 123-4567" />
        </Field>
        <Field>
          <FieldLabel htmlFor="form-country">Country</FieldLabel>
          <Select
            items={[
              { label: "United States", value: "us" },
              { label: "United Kingdom", value: "uk" },
              { label: "Canada", value: "ca" },
            ]}
            defaultValue="us"
          >
            <SelectTrigger id="form-country">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="us">United States</SelectItem>
                <SelectItem value="uk">United Kingdom</SelectItem>
                <SelectItem value="ca">Canada</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="form-address">Address</FieldLabel>
        <Input id="form-address" type="text" placeholder="123 Main St" />
      </Field>
      <Field orientation="horizontal">
        <Button type="button" variant="outline">
          Cancel
        </Button>
        <Button type="submit">Submit</Button>
      </Field>
    </FieldGroup>
  </form>
))

export const Rtl = meta.story(() => (
  <Field dir="rtl">
    <FieldLabel htmlFor="input-rtl-api-key">مفتاح API</FieldLabel>
    <Input
      id="input-rtl-api-key"
      type="password"
      placeholder="sk-..."
      dir="rtl"
    />
    <FieldDescription>مفتاح API الخاص بك مشفر ومخزن بأمان.</FieldDescription>
  </Field>
))
