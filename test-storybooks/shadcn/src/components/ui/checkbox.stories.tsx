import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import * as React from "react"

import preview from "#.storybook/preview"

/** A control that allows the user to toggle between checked and not checked. */
const meta = preview.meta({ title: "Components/Checkbox", component: Checkbox })

export const Demo = meta.story(() => (
  <FieldGroup className="max-w-sm">
    <Field orientation="horizontal">
      <Checkbox id="terms-checkbox" name="terms-checkbox" />
      <Label htmlFor="terms-checkbox">Accept terms and conditions</Label>
    </Field>
    <Field orientation="horizontal">
      <Checkbox id="terms-checkbox-2" name="terms-checkbox-2" defaultChecked />
      <FieldContent>
        <FieldLabel htmlFor="terms-checkbox-2">
          Accept terms and conditions
        </FieldLabel>
        <FieldDescription>
          By clicking this checkbox, you agree to the terms.
        </FieldDescription>
      </FieldContent>
    </Field>
    <Field orientation="horizontal" data-disabled>
      <Checkbox id="toggle-checkbox" name="toggle-checkbox" disabled />
      <FieldLabel htmlFor="toggle-checkbox">Enable notifications</FieldLabel>
    </Field>
    <FieldLabel>
      <Field orientation="horizontal">
        <Checkbox id="toggle-checkbox-2" name="toggle-checkbox-2" />
        <FieldContent>
          <FieldTitle>Enable notifications</FieldTitle>
          <FieldDescription>
            You can enable or disable notifications at any time.
          </FieldDescription>
        </FieldContent>
      </Field>
    </FieldLabel>
  </FieldGroup>
))

/**
 * Set `aria-invalid` on the checkbox and `data-invalid` on the field wrapper to
 * show the invalid styles.
 */
export const Invalid = meta.story(() => (
  <FieldGroup className="mx-auto w-56">
    <Field orientation="horizontal" data-invalid>
      <Checkbox
        id="terms-checkbox-invalid"
        name="terms-checkbox-invalid"
        aria-invalid
      />
      <FieldLabel htmlFor="terms-checkbox-invalid">
        Accept terms and conditions
      </FieldLabel>
    </Field>
  </FieldGroup>
))

/** Pair the checkbox with `Field` and `FieldLabel` for proper layout and labeling. */
export const Basic = meta.story(() => (
  <FieldGroup className="mx-auto w-56">
    <Field orientation="horizontal">
      <Checkbox id="terms-checkbox-basic" name="terms-checkbox-basic" />
      <FieldLabel htmlFor="terms-checkbox-basic">
        Accept terms and conditions
      </FieldLabel>
    </Field>
  </FieldGroup>
))

/** Use `FieldContent` and `FieldDescription` for helper text. */
export const Description = meta.story(() => (
  <FieldGroup className="mx-auto w-72">
    <Field orientation="horizontal">
      <Checkbox
        id="terms-checkbox-desc"
        name="terms-checkbox-desc"
        defaultChecked
      />
      <FieldContent>
        <FieldLabel htmlFor="terms-checkbox-desc">
          Accept terms and conditions
        </FieldLabel>
        <FieldDescription>
          By clicking this checkbox, you agree to the terms and conditions.
        </FieldDescription>
      </FieldContent>
    </Field>
  </FieldGroup>
))

/** Use the `disabled` prop to prevent interaction and add the `data-disabled` attribute to the `<Field>` component for disabled styles. */
export const Disabled = meta.story(() => (
  <FieldGroup className="mx-auto w-56">
    <Field orientation="horizontal" data-disabled>
      <Checkbox
        id="toggle-checkbox-disabled"
        name="toggle-checkbox-disabled"
        disabled
      />
      <FieldLabel htmlFor="toggle-checkbox-disabled">
        Enable notifications
      </FieldLabel>
    </Field>
  </FieldGroup>
))

/** Use multiple fields to create a checkbox list. */
export const Group = meta.story(() => (
  <FieldSet>
    <FieldLegend variant="label">Show these items on the desktop:</FieldLegend>
    <FieldDescription>
      Select the items you want to show on the desktop.
    </FieldDescription>
    <FieldGroup className="gap-3">
      <Field orientation="horizontal">
        <Checkbox
          id="finder-pref-9k2-hard-disks-ljj-checkbox"
          name="finder-pref-9k2-hard-disks-ljj-checkbox"
          defaultChecked
        />
        <FieldLabel
          htmlFor="finder-pref-9k2-hard-disks-ljj-checkbox"
          className="font-normal"
        >
          Hard disks
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="finder-pref-9k2-external-disks-1yg-checkbox"
          name="finder-pref-9k2-external-disks-1yg-checkbox"
          defaultChecked
        />
        <FieldLabel
          htmlFor="finder-pref-9k2-external-disks-1yg-checkbox"
          className="font-normal"
        >
          External disks
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="finder-pref-9k2-cds-dvds-fzt-checkbox"
          name="finder-pref-9k2-cds-dvds-fzt-checkbox"
        />
        <FieldLabel
          htmlFor="finder-pref-9k2-cds-dvds-fzt-checkbox"
          className="font-normal"
        >
          CDs, DVDs, and iPods
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="finder-pref-9k2-connected-servers-6l2-checkbox"
          name="finder-pref-9k2-connected-servers-6l2-checkbox"
        />
        <FieldLabel
          htmlFor="finder-pref-9k2-connected-servers-6l2-checkbox"
          className="font-normal"
        >
          Connected servers
        </FieldLabel>
      </Field>
    </FieldGroup>
  </FieldSet>
))

export const CheckboxTable = meta.story(() => {
  const [selectedRows, setSelectedRows] = React.useState<Set<string>>(
    new Set(["1"])
  )

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox
              id="select-all-checkbox"
              name="select-all-checkbox"
              checked={selectedRows.size === 4}
              onCheckedChange={(checked) => {
                if (checked) {
                  setSelectedRows(new Set(["1", "2", "3", "4"]))
                } else {
                  setSelectedRows(new Set())
                }
              }}
            />
          </TableHead>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow data-state={selectedRows.has("1") ? "selected" : undefined}>
          <TableCell>
            <Checkbox
              id="row-1-checkbox"
              name="row-1-checkbox"
              checked={selectedRows.has("1")}
              onCheckedChange={(checked) => {
                const newSelected = new Set(selectedRows)
                if (checked === true) {
                  newSelected.add("1")
                } else {
                  newSelected.delete("1")
                }
                setSelectedRows(newSelected)
              }}
            />
          </TableCell>
          <TableCell className="font-medium">Sarah Chen</TableCell>
          <TableCell>sarah.chen@example.com</TableCell>
          <TableCell>Admin</TableCell>
        </TableRow>
        <TableRow data-state={selectedRows.has("2") ? "selected" : undefined}>
          <TableCell>
            <Checkbox
              id="row-2-checkbox"
              name="row-2-checkbox"
              checked={selectedRows.has("2")}
              onCheckedChange={(checked) => {
                const newSelected = new Set(selectedRows)
                if (checked === true) {
                  newSelected.add("2")
                } else {
                  newSelected.delete("2")
                }
                setSelectedRows(newSelected)
              }}
            />
          </TableCell>
          <TableCell className="font-medium">Marcus Rodriguez</TableCell>
          <TableCell>marcus.rodriguez@example.com</TableCell>
          <TableCell>User</TableCell>
        </TableRow>
        <TableRow data-state={selectedRows.has("3") ? "selected" : undefined}>
          <TableCell>
            <Checkbox
              id="row-3-checkbox"
              name="row-3-checkbox"
              checked={selectedRows.has("3")}
              onCheckedChange={(checked) => {
                const newSelected = new Set(selectedRows)
                if (checked === true) {
                  newSelected.add("3")
                } else {
                  newSelected.delete("3")
                }
                setSelectedRows(newSelected)
              }}
            />
          </TableCell>
          <TableCell className="font-medium">Priya Patel</TableCell>
          <TableCell>priya.patel@example.com</TableCell>
          <TableCell>User</TableCell>
        </TableRow>
        <TableRow data-state={selectedRows.has("4") ? "selected" : undefined}>
          <TableCell>
            <Checkbox
              id="row-4-checkbox"
              name="row-4-checkbox"
              checked={selectedRows.has("4")}
              onCheckedChange={(checked) => {
                const newSelected = new Set(selectedRows)
                if (checked === true) {
                  newSelected.add("4")
                } else {
                  newSelected.delete("4")
                }
                setSelectedRows(newSelected)
              }}
            />
          </TableCell>
          <TableCell className="font-medium">David Kim</TableCell>
          <TableCell>david.kim@example.com</TableCell>
          <TableCell>Editor</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
})

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <FieldGroup className="max-w-sm" dir="rtl">
    <Field orientation="horizontal">
      <Checkbox id="terms-checkbox-rtl" name="terms-checkbox" />
      <Label htmlFor="terms-checkbox-rtl">قبول الشروط والأحكام</Label>
    </Field>
    <Field orientation="horizontal">
      <Checkbox
        id="terms-checkbox-2-rtl"
        name="terms-checkbox-2"
        defaultChecked
      />
      <FieldContent>
        <FieldLabel htmlFor="terms-checkbox-2-rtl">
          قبول الشروط والأحكام
        </FieldLabel>
        <FieldDescription>
          بالنقر على هذا المربع، فإنك توافق على الشروط.
        </FieldDescription>
      </FieldContent>
    </Field>
    <Field orientation="horizontal" data-disabled>
      <Checkbox id="toggle-checkbox-rtl" name="toggle-checkbox" disabled />
      <FieldLabel htmlFor="toggle-checkbox-rtl">تفعيل الإشعارات</FieldLabel>
    </Field>
    <FieldLabel>
      <Field orientation="horizontal">
        <Checkbox id="toggle-checkbox-2" name="toggle-checkbox-2" />
        <FieldContent>
          <FieldTitle>تفعيل الإشعارات</FieldTitle>
          <FieldDescription>
            يمكنك تفعيل أو إلغاء تفعيل الإشعارات في أي وقت.
          </FieldDescription>
        </FieldContent>
      </Field>
    </FieldLabel>
  </FieldGroup>
))
