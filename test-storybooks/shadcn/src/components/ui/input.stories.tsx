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

/** A text input component for forms and user data entry with built-in styling and accessibility features. */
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

/**
 * Use `Field`, `FieldLabel`, and `FieldDescription` to create an input with a
 * label and description.
 */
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

/** Use `FieldGroup` to show multiple `Field` blocks and to build forms. */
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

/** Use the `disabled` prop to disable the input. To style the disabled state, add the `data-disabled` attribute to the `Field` component. */
export const Disabled = meta.story(() => (
  <Field data-disabled>
    <FieldLabel htmlFor="input-demo-disabled">Email</FieldLabel>
    <Input id="input-demo-disabled" type="email" placeholder="Email" disabled />
    <FieldDescription>This field is currently disabled.</FieldDescription>
  </Field>
))

/** Use the `aria-invalid` prop to mark the input as invalid. To style the invalid state, add the `data-invalid` attribute to the `Field` component. */
export const Invalid = meta.story(() => (
  <Field data-invalid>
    <FieldLabel htmlFor="input-invalid">Invalid Input</FieldLabel>
    <Input id="input-invalid" placeholder="Error" aria-invalid />
    <FieldDescription>This field contains validation errors.</FieldDescription>
  </Field>
))

/** Use the `type="file"` prop to create a file input. */
export const InputFile = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="picture">Picture</FieldLabel>
    <Input id="picture" type="file" />
    <FieldDescription>Select a picture to upload.</FieldDescription>
  </Field>
))

/**
 * Use `Field` with `orientation="horizontal"` to create an inline input.
 * Pair with `Button` to create a search input with a button.
 */
export const Inline = meta.story(() => (
  <Field orientation="horizontal">
    <Input type="search" placeholder="Search..." />
    <Button>Search</Button>
  </Field>
))

/** Use a grid layout to place multiple inputs side by side. */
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

/** Use the `required` attribute to indicate required inputs. */
export const Required = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-required">
      Required Field <span className="text-destructive">*</span>
    </FieldLabel>
    <Input id="input-required" placeholder="This field is required" required />
    <FieldDescription>This field must be filled out.</FieldDescription>
  </Field>
))

/** Use `Badge` in the label to highlight a recommended field. */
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

/** To add icons, text, or buttons inside an input, use the `InputGroup` component. See the [Input Group](/docs/components/input-group) component for more examples. */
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

/** To add buttons to an input, use the `ButtonGroup` component. See the [Button Group](/docs/components/button-group) component for more examples. */
export const InputButtonGroup = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="input-button-group">Search</FieldLabel>
    <ButtonGroup>
      <Input id="input-button-group" placeholder="Type to search..." />
      <Button variant="outline">Search</Button>
    </ButtonGroup>
  </Field>
))

/** A full form example with multiple inputs, a select, and a button. */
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

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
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
