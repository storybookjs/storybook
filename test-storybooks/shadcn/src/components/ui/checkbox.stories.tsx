import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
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
  const tableData = [
    {
      id: "1",
      name: "Sarah Chen",
      email: "sarah.chen@example.com",
      role: "Admin",
    },
    {
      id: "2",
      name: "Marcus Rodriguez",
      email: "marcus.rodriguez@example.com",
      role: "User",
    },
    {
      id: "3",
      name: "Priya Patel",
      email: "priya.patel@example.com",
      role: "User",
    },
    {
      id: "4",
      name: "David Kim",
      email: "david.kim@example.com",
      role: "Editor",
    },
  ]

  const [selectedRows, setSelectedRows] = React.useState<Set<string>>(
    new Set(["1"])
  )

  const selectAll = selectedRows.size === tableData.length

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedRows(new Set(tableData.map((row) => row.id)))
    } else {
      setSelectedRows(new Set())
    }
  }

  const handleSelectRow = (id: string, checked: boolean) => {
    const newSelected = new Set(selectedRows)
    if (checked) {
      newSelected.add(id)
    } else {
      newSelected.delete(id)
    }
    setSelectedRows(newSelected)
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8">
            <Checkbox
              id="select-all-checkbox"
              name="select-all-checkbox"
              checked={selectAll}
              onCheckedChange={handleSelectAll}
            />
          </TableHead>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tableData.map((row) => (
          <TableRow
            key={row.id}
            data-state={selectedRows.has(row.id) ? "selected" : undefined}
          >
            <TableCell>
              <Checkbox
                id={`row-${row.id}-checkbox`}
                name={`row-${row.id}-checkbox`}
                checked={selectedRows.has(row.id)}
                onCheckedChange={(checked) =>
                  handleSelectRow(row.id, checked === true)
                }
              />
            </TableCell>
            <TableCell className="font-medium">{row.name}</TableCell>
            <TableCell>{row.email}</TableCell>
            <TableCell>{row.role}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
})

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        acceptTerms: "Accept terms and conditions",
        acceptTermsDescription:
          "By clicking this checkbox, you agree to the terms.",
        enableNotifications: "Enable notifications",
        enableNotificationsDescription:
          "You can enable or disable notifications at any time.",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        acceptTerms: "قبول الشروط والأحكام",
        acceptTermsDescription: "بالنقر على هذا المربع، فإنك توافق على الشروط.",
        enableNotifications: "تفعيل الإشعارات",
        enableNotificationsDescription:
          "يمكنك تفعيل أو إلغاء تفعيل الإشعارات في أي وقت.",
      },
    },
    he: {
      dir: "rtl",
      values: {
        acceptTerms: "קבל תנאים והגבלות",
        acceptTermsDescription:
          "על ידי לחיצה על תיבת הסימון הזו, אתה מסכים לתנאים.",
        enableNotifications: "הפעל התראות",
        enableNotificationsDescription:
          "אתה יכול להפעיל או להשבית התראות בכל עת.",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <FieldGroup className="max-w-sm" dir={dir}>
      <Field orientation="horizontal">
        <Checkbox id="terms-checkbox-rtl" name="terms-checkbox" />
        <Label htmlFor="terms-checkbox-rtl">{t.acceptTerms}</Label>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="terms-checkbox-2-rtl"
          name="terms-checkbox-2"
          defaultChecked
        />
        <FieldContent>
          <FieldLabel htmlFor="terms-checkbox-2-rtl">
            {t.acceptTerms}
          </FieldLabel>
          <FieldDescription>{t.acceptTermsDescription}</FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal" data-disabled>
        <Checkbox id="toggle-checkbox-rtl" name="toggle-checkbox" disabled />
        <FieldLabel htmlFor="toggle-checkbox-rtl">
          {t.enableNotifications}
        </FieldLabel>
      </Field>
      <FieldLabel>
        <Field orientation="horizontal">
          <Checkbox id="toggle-checkbox-2" name="toggle-checkbox-2" />
          <FieldContent>
            <FieldTitle>{t.enableNotifications}</FieldTitle>
            <FieldDescription>
              {t.enableNotificationsDescription}
            </FieldDescription>
          </FieldContent>
        </Field>
      </FieldLabel>
    </FieldGroup>
  )
})
