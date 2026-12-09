import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import * as React from "react"

import preview from "#.storybook/preview"

/** Combine labels, controls, and help text to compose accessible form fields and grouped inputs. */
const meta = preview.meta({ title: "Components/Field", component: Field })

export const Demo = meta.story(() => (
  <div className="w-full max-w-md">
    <form>
      <FieldGroup>
        <FieldSet>
          <FieldLegend>Payment Method</FieldLegend>
          <FieldDescription>
            All transactions are secure and encrypted
          </FieldDescription>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-card-name-43j">
                Name on Card
              </FieldLabel>
              <Input
                id="checkout-7j9-card-name-43j"
                placeholder="Evil Rabbit"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-card-number-uw1">
                Card Number
              </FieldLabel>
              <Input
                id="checkout-7j9-card-number-uw1"
                placeholder="1234 5678 9012 3456"
                required
              />
              <FieldDescription>
                Enter your 16-digit card number
              </FieldDescription>
            </Field>
            <div className="grid grid-cols-3 gap-4">
              <Field>
                <FieldLabel htmlFor="checkout-exp-month-ts6">Month</FieldLabel>
                <Select
                  items={[
                    { label: "MM", value: null },
                    { label: "01", value: "01" },
                    { label: "02", value: "02" },
                    { label: "03", value: "03" },
                    { label: "04", value: "04" },
                    { label: "05", value: "05" },
                    { label: "06", value: "06" },
                    { label: "07", value: "07" },
                    { label: "08", value: "08" },
                    { label: "09", value: "09" },
                    { label: "10", value: "10" },
                    { label: "11", value: "11" },
                    { label: "12", value: "12" },
                  ]}
                >
                  <SelectTrigger id="checkout-exp-month-ts6">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={null}>MM</SelectItem>
                      <SelectItem value="01">01</SelectItem>
                      <SelectItem value="02">02</SelectItem>
                      <SelectItem value="03">03</SelectItem>
                      <SelectItem value="04">04</SelectItem>
                      <SelectItem value="05">05</SelectItem>
                      <SelectItem value="06">06</SelectItem>
                      <SelectItem value="07">07</SelectItem>
                      <SelectItem value="08">08</SelectItem>
                      <SelectItem value="09">09</SelectItem>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="11">11</SelectItem>
                      <SelectItem value="12">12</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="checkout-7j9-exp-year-f59">
                  Year
                </FieldLabel>
                <Select
                  items={[
                    { label: "YYYY", value: null },
                    { label: "2024", value: "2024" },
                    { label: "2025", value: "2025" },
                    { label: "2026", value: "2026" },
                    { label: "2027", value: "2027" },
                    { label: "2028", value: "2028" },
                    { label: "2029", value: "2029" },
                  ]}
                >
                  <SelectTrigger id="checkout-7j9-exp-year-f59">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={null}>YYYY</SelectItem>
                      <SelectItem value="2024">2024</SelectItem>
                      <SelectItem value="2025">2025</SelectItem>
                      <SelectItem value="2026">2026</SelectItem>
                      <SelectItem value="2027">2027</SelectItem>
                      <SelectItem value="2028">2028</SelectItem>
                      <SelectItem value="2029">2029</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="checkout-7j9-cvv">CVV</FieldLabel>
                <Input id="checkout-7j9-cvv" placeholder="123" required />
              </Field>
            </div>
          </FieldGroup>
        </FieldSet>
        <FieldSeparator />
        <FieldSet>
          <FieldLegend>Billing Address</FieldLegend>
          <FieldDescription>
            The billing address associated with your payment method
          </FieldDescription>
          <FieldGroup>
            <Field orientation="horizontal">
              <Checkbox id="checkout-7j9-same-as-shipping-wgm" defaultChecked />
              <FieldLabel
                htmlFor="checkout-7j9-same-as-shipping-wgm"
                className="font-normal"
              >
                Same as shipping address
              </FieldLabel>
            </Field>
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-optional-comments">
                Comments
              </FieldLabel>
              <Textarea
                id="checkout-7j9-optional-comments"
                placeholder="Add any additional comments"
                className="resize-none"
              />
            </Field>
          </FieldGroup>
        </FieldSet>
        <Field orientation="horizontal">
          <Button type="submit">Submit</Button>
          <Button variant="outline" type="button">
            Cancel
          </Button>
        </Field>
      </FieldGroup>
    </form>
  </div>
))

export const FieldInput = meta.story(() => (
  <FieldSet className="w-full max-w-xs">
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="username">Username</FieldLabel>
        <Input id="username" type="text" placeholder="Max Leiter" />
        <FieldDescription>
          Choose a unique username for your account.
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <FieldDescription>Must be at least 8 characters long.</FieldDescription>
        <Input id="password" type="password" placeholder="••••••••" />
      </Field>
    </FieldGroup>
  </FieldSet>
))

export const FieldTextarea = meta.story(() => (
  <FieldSet className="w-full max-w-xs">
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="feedback">Feedback</FieldLabel>
        <Textarea
          id="feedback"
          placeholder="Your feedback helps us improve..."
          rows={4}
        />
        <FieldDescription>
          Share your thoughts about our service.
        </FieldDescription>
      </Field>
    </FieldGroup>
  </FieldSet>
))

export const FieldSelect = meta.story(() => (
  <Field className="w-full max-w-xs">
    <FieldLabel>Department</FieldLabel>
    <Select
      items={[
        { label: "Choose department", value: null },
        { label: "Engineering", value: "engineering" },
        { label: "Design", value: "design" },
        { label: "Marketing", value: "marketing" },
        { label: "Sales", value: "sales" },
        { label: "Customer Support", value: "support" },
        { label: "Human Resources", value: "hr" },
        { label: "Finance", value: "finance" },
        { label: "Operations", value: "operations" },
      ]}
    >
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={null}>Choose department</SelectItem>
          <SelectItem value="engineering">Engineering</SelectItem>
          <SelectItem value="design">Design</SelectItem>
          <SelectItem value="marketing">Marketing</SelectItem>
          <SelectItem value="sales">Sales</SelectItem>
          <SelectItem value="support">Customer Support</SelectItem>
          <SelectItem value="hr">Human Resources</SelectItem>
          <SelectItem value="finance">Finance</SelectItem>
          <SelectItem value="operations">Operations</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
    <FieldDescription>Select your department or area of work.</FieldDescription>
  </Field>
))

export const FieldSlider = meta.story(() => {
  const [value, setValue] = React.useState([200, 800])

  return (
    <Field className="w-full max-w-xs">
      <FieldTitle>Price Range</FieldTitle>
      <FieldDescription>
        Set your budget range ($
        <span className="font-medium tabular-nums">{value[0]}</span> -{" "}
        <span className="font-medium tabular-nums">{value[1]}</span>).
      </FieldDescription>
      <Slider
        value={value}
        onValueChange={(value) => setValue(value as [number, number])}
        max={1000}
        min={0}
        step={10}
        className="mt-2 w-full"
        aria-label="Price Range"
      />
    </Field>
  )
})

export const Fieldset = meta.story(() => (
  <FieldSet className="w-full max-w-sm">
    <FieldLegend>Address Information</FieldLegend>
    <FieldDescription>
      We need your address to deliver your order.
    </FieldDescription>
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="street">Street Address</FieldLabel>
        <Input id="street" type="text" placeholder="123 Main St" />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="city">City</FieldLabel>
          <Input id="city" type="text" placeholder="New York" />
        </Field>
        <Field>
          <FieldLabel htmlFor="zip">Postal Code</FieldLabel>
          <Input id="zip" type="text" placeholder="90502" />
        </Field>
      </div>
    </FieldGroup>
  </FieldSet>
))

export const FieldCheckbox = meta.story(() => (
  <FieldGroup className="w-full max-w-xs">
    <FieldSet>
      <FieldLegend variant="label">Show these items on the desktop</FieldLegend>
      <FieldDescription>
        Select the items you want to show on the desktop.
      </FieldDescription>
      <FieldGroup className="gap-3">
        <Field orientation="horizontal">
          <Checkbox id="finder-pref-9k2-hard-disks-ljj" />
          <FieldLabel
            htmlFor="finder-pref-9k2-hard-disks-ljj"
            className="font-normal"
            defaultChecked
          >
            Hard disks
          </FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="finder-pref-9k2-external-disks-1yg" />
          <FieldLabel
            htmlFor="finder-pref-9k2-external-disks-1yg"
            className="font-normal"
          >
            External disks
          </FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="finder-pref-9k2-cds-dvds-fzt" />
          <FieldLabel
            htmlFor="finder-pref-9k2-cds-dvds-fzt"
            className="font-normal"
          >
            CDs, DVDs, and iPods
          </FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="finder-pref-9k2-connected-servers-6l2" />
          <FieldLabel
            htmlFor="finder-pref-9k2-connected-servers-6l2"
            className="font-normal"
          >
            Connected servers
          </FieldLabel>
        </Field>
      </FieldGroup>
    </FieldSet>
    <FieldSeparator />
    <Field orientation="horizontal">
      <Checkbox id="finder-pref-9k2-sync-folders-nep" defaultChecked />
      <FieldContent>
        <FieldLabel htmlFor="finder-pref-9k2-sync-folders-nep">
          Sync Desktop & Documents folders
        </FieldLabel>
        <FieldDescription>
          Your Desktop & Documents folders are being synced with iCloud Drive.
          You can access them from other devices.
        </FieldDescription>
      </FieldContent>
    </Field>
  </FieldGroup>
))

export const Radio = meta.story(() => (
  <FieldSet className="w-full max-w-xs">
    <FieldLegend variant="label">Subscription Plan</FieldLegend>
    <FieldDescription>
      Yearly and lifetime plans offer significant savings.
    </FieldDescription>
    <RadioGroup defaultValue="monthly">
      <Field orientation="horizontal">
        <RadioGroupItem value="monthly" id="plan-monthly" />
        <FieldLabel htmlFor="plan-monthly" className="font-normal">
          Monthly ($9.99/month)
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="yearly" id="plan-yearly" />
        <FieldLabel htmlFor="plan-yearly" className="font-normal">
          Yearly ($99.99/year)
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="lifetime" id="plan-lifetime" />
        <FieldLabel htmlFor="plan-lifetime" className="font-normal">
          Lifetime ($299.99)
        </FieldLabel>
      </Field>
    </RadioGroup>
  </FieldSet>
))

export const FieldSwitch = meta.story(() => (
  <Field orientation="horizontal" className="w-fit">
    <FieldLabel htmlFor="2fa">Multi-factor authentication</FieldLabel>
    <Switch id="2fa" />
  </Field>
))

/** Wrap `Field` components inside `FieldLabel` to create selectable field groups. This works with `RadioItem`, `Checkbox` and `Switch` components. */
export const ChoiceCard = meta.story(() => (
  <FieldGroup className="w-full max-w-xs">
    <FieldSet>
      <FieldLegend variant="label">Compute Environment</FieldLegend>
      <FieldDescription>
        Select the compute environment for your cluster.
      </FieldDescription>
      <RadioGroup defaultValue="kubernetes">
        <FieldLabel htmlFor="kubernetes-r2h">
          <Field orientation="horizontal">
            <FieldContent>
              <FieldTitle>Kubernetes</FieldTitle>
              <FieldDescription>
                Run GPU workloads on a K8s cluster.
              </FieldDescription>
            </FieldContent>
            <RadioGroupItem value="kubernetes" id="kubernetes-r2h" />
          </Field>
        </FieldLabel>
        <FieldLabel htmlFor="vm-z4k">
          <Field orientation="horizontal">
            <FieldContent>
              <FieldTitle>Virtual Machine</FieldTitle>
              <FieldDescription>
                Access a cluster to run GPU workloads.
              </FieldDescription>
            </FieldContent>
            <RadioGroupItem value="vm" id="vm-z4k" />
          </Field>
        </FieldLabel>
      </RadioGroup>
    </FieldSet>
  </FieldGroup>
))

/** Stack `Field` components with `FieldGroup`. Add `FieldSeparator` to divide them. */
export const Group = meta.story(() => (
  <FieldGroup className="w-full max-w-xs">
    <FieldSet>
      <FieldLabel>Responses</FieldLabel>
      <FieldDescription>
        Get notified when ChatGPT responds to requests that take time, like
        research or image generation.
      </FieldDescription>
      <FieldGroup data-slot="checkbox-group">
        <Field orientation="horizontal">
          <Checkbox id="push" defaultChecked disabled />
          <FieldLabel htmlFor="push" className="font-normal">
            Push notifications
          </FieldLabel>
        </Field>
      </FieldGroup>
    </FieldSet>
    <FieldSeparator />
    <FieldSet>
      <FieldLabel>Tasks</FieldLabel>
      <FieldDescription>
        Get notified when tasks you&apos;ve created have updates.{" "}
        <a href="#">Manage tasks</a>
      </FieldDescription>
      <FieldGroup data-slot="checkbox-group">
        <Field orientation="horizontal">
          <Checkbox id="push-tasks" />
          <FieldLabel htmlFor="push-tasks" className="font-normal">
            Push notifications
          </FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="email-tasks" />
          <FieldLabel htmlFor="email-tasks" className="font-normal">
            Email notifications
          </FieldLabel>
        </Field>
      </FieldGroup>
    </FieldSet>
  </FieldGroup>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="w-full max-w-md py-6" dir="rtl">
    <form>
      <FieldGroup>
        <FieldSet>
          <FieldLegend>طريقة الدفع</FieldLegend>
          <FieldDescription>جميع المعاملات آمنة ومشفرة</FieldDescription>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-card-name-43j-rtl">
                الاسم على البطاقة
              </FieldLabel>
              <Input
                id="checkout-7j9-card-name-43j-rtl"
                placeholder="Evil Rabbit"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-card-number-uw1-rtl">
                رقم البطاقة
              </FieldLabel>
              <Input
                id="checkout-7j9-card-number-uw1-rtl"
                placeholder="1234 5678 9012 3456"
                required
              />
              <FieldDescription>
                أدخل رقم البطاقة المكون من 16 رقمًا
              </FieldDescription>
            </Field>
            <div className="grid grid-cols-3 gap-4">
              <Field>
                <FieldLabel htmlFor="checkout-exp-month-ts6-rtl">
                  الشهر
                </FieldLabel>
                <Select
                  items={[
                    { label: "MM", value: null },
                    { label: "01", value: "01" },
                    { label: "02", value: "02" },
                    { label: "03", value: "03" },
                    { label: "04", value: "04" },
                    { label: "05", value: "05" },
                    { label: "06", value: "06" },
                    { label: "07", value: "07" },
                    { label: "08", value: "08" },
                    { label: "09", value: "09" },
                    { label: "10", value: "10" },
                    { label: "11", value: "11" },
                    { label: "12", value: "12" },
                  ]}
                >
                  <SelectTrigger id="checkout-exp-month-ts6-rtl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectGroup>
                      <SelectItem value={null}>ش.ش</SelectItem>
                      <SelectItem value="01">٠١</SelectItem>
                      <SelectItem value="02">٠٢</SelectItem>
                      <SelectItem value="03">٠٣</SelectItem>
                      <SelectItem value="04">٠٤</SelectItem>
                      <SelectItem value="05">٠٥</SelectItem>
                      <SelectItem value="06">٠٦</SelectItem>
                      <SelectItem value="07">٠٧</SelectItem>
                      <SelectItem value="08">٠٨</SelectItem>
                      <SelectItem value="09">٠٩</SelectItem>
                      <SelectItem value="10">١٠</SelectItem>
                      <SelectItem value="11">١١</SelectItem>
                      <SelectItem value="12">١٢</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="checkout-7j9-exp-year-f59-rtl">
                  السنة
                </FieldLabel>
                <Select
                  items={[
                    { label: "YYYY", value: null },
                    { label: "2024", value: "2024" },
                    { label: "2025", value: "2025" },
                    { label: "2026", value: "2026" },
                    { label: "2027", value: "2027" },
                    { label: "2028", value: "2028" },
                    { label: "2029", value: "2029" },
                  ]}
                >
                  <SelectTrigger id="checkout-7j9-exp-year-f59-rtl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    <SelectGroup>
                      <SelectItem value={null}>YYYY</SelectItem>
                      <SelectItem value="2024">2024</SelectItem>
                      <SelectItem value="2025">2025</SelectItem>
                      <SelectItem value="2026">2026</SelectItem>
                      <SelectItem value="2027">2027</SelectItem>
                      <SelectItem value="2028">2028</SelectItem>
                      <SelectItem value="2029">2029</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="checkout-7j9-cvv-rtl">CVV</FieldLabel>
                <Input id="checkout-7j9-cvv-rtl" placeholder="123" required />
              </Field>
            </div>
          </FieldGroup>
        </FieldSet>
        <FieldSeparator />
        <FieldSet>
          <FieldLegend>عنوان الفوترة</FieldLegend>
          <FieldDescription>
            عنوان الفوترة المرتبط بطريقة الدفع الخاصة بك
          </FieldDescription>
          <FieldGroup>
            <Field orientation="horizontal">
              <Checkbox
                id="checkout-7j9-same-as-shipping-wgm-rtl"
                defaultChecked
              />
              <FieldLabel
                htmlFor="checkout-7j9-same-as-shipping-wgm-rtl"
                className="font-normal"
              >
                نفس عنوان الشحن
              </FieldLabel>
            </Field>
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="checkout-7j9-optional-comments-rtl">
                تعليقات
              </FieldLabel>
              <Textarea
                id="checkout-7j9-optional-comments-rtl"
                placeholder="أضف أي تعليقات إضافية"
                className="resize-none"
              />
            </Field>
          </FieldGroup>
        </FieldSet>
        <Field orientation="horizontal">
          <Button type="submit">إرسال</Button>
          <Button variant="outline" type="button">
            إلغاء
          </Button>
        </Field>
      </FieldGroup>
    </form>
  </div>
))

/**
 * - **Vertical fields:** Default orientation stacks label, control, and helper text—ideal for mobile-first layouts.
 * - **Horizontal fields:** Set `orientation="horizontal"` on `Field` to align the label and control side-by-side. Pair with `FieldContent` to keep descriptions aligned.
 * - **Responsive fields:** Set `orientation="responsive"` for automatic column layouts inside container-aware parents. Apply `@container/field-group` classes on `FieldGroup` to switch orientations at specific breakpoints.
 */
export const Responsive = meta.story(() => (
  <div className="w-full max-w-lg">
    <form>
      <FieldSet>
        <FieldLegend>Profile</FieldLegend>
        <FieldDescription>Fill in your profile information.</FieldDescription>
        <FieldGroup>
          <Field orientation="responsive">
            <FieldContent>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <FieldDescription>
                Provide your full name for identification
              </FieldDescription>
            </FieldContent>
            <Input id="name" placeholder="Evil Rabbit" required />
          </Field>
          <Field orientation="responsive">
            <Button type="submit">Submit</Button>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </Field>
        </FieldGroup>
      </FieldSet>
    </form>
  </div>
))
