import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

/**
 * Combine labels, controls, and help text to compose accessible form fields and grouped inputs.
 */
const meta = {
  title: 'Components/Field',
  component: Field,
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Button,
      Checkbox,
      Field,
      FieldDescription,
      FieldGroup,
      FieldLabel,
      FieldLegend,
      FieldSeparator,
      FieldSet,
      Input,
      Select,
      SelectContent,
      SelectItem,
      SelectTrigger,
      SelectValue,
      Textarea,
    },
    template: `
      <div class="w-full max-w-md">
        <form>
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Payment Method</FieldLegend>
              <FieldDescription>
                All transactions are secure and encrypted
              </FieldDescription>
              <FieldGroup>
                <Field>
                  <FieldLabel for="checkout-7j9-card-name-43j">
                    Name on Card
                  </FieldLabel>
                  <Input
                    id="checkout-7j9-card-name-43j"
                    placeholder="Evil Rabbit"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel for="checkout-7j9-card-number-uw1">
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
                <div class="grid grid-cols-3 gap-4">
                  <Field>
                    <FieldLabel for="checkout-exp-month-ts6">
                      Month
                    </FieldLabel>
                    <Select default-value="">
                      <SelectTrigger id="checkout-exp-month-ts6">
                        <SelectValue placeholder="MM" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="01">
                          01
                        </SelectItem>
                        <SelectItem value="02">
                          02
                        </SelectItem>
                        <SelectItem value="03">
                          03
                        </SelectItem>
                        <SelectItem value="04">
                          04
                        </SelectItem>
                        <SelectItem value="05">
                          05
                        </SelectItem>
                        <SelectItem value="06">
                          06
                        </SelectItem>
                        <SelectItem value="07">
                          07
                        </SelectItem>
                        <SelectItem value="08">
                          08
                        </SelectItem>
                        <SelectItem value="09">
                          09
                        </SelectItem>
                        <SelectItem value="10">
                          10
                        </SelectItem>
                        <SelectItem value="11">
                          11
                        </SelectItem>
                        <SelectItem value="12">
                          12
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel for="checkout-7j9-exp-year-f59">
                      Year
                    </FieldLabel>
                    <Select default-value="">
                      <SelectTrigger id="checkout-7j9-exp-year-f59">
                        <SelectValue placeholder="YYYY" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2024">
                          2024
                        </SelectItem>
                        <SelectItem value="2025">
                          2025
                        </SelectItem>
                        <SelectItem value="2026">
                          2026
                        </SelectItem>
                        <SelectItem value="2027">
                          2027
                        </SelectItem>
                        <SelectItem value="2028">
                          2028
                        </SelectItem>
                        <SelectItem value="2029">
                          2029
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel for="checkout-7j9-cvv">
                      CVV
                    </FieldLabel>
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
                  <Checkbox
                    id="checkout-7j9-same-as-shipping-wgm"
                    :default-value="true"
                  />
                  <FieldLabel
                    for="checkout-7j9-same-as-shipping-wgm"
                    class="font-normal"
                  >
                    Same as shipping address
                  </FieldLabel>
                </Field>
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldGroup>
                <Field>
                  <FieldLabel for="checkout-7j9-optional-comments">
                    Comments
                  </FieldLabel>
                  <Textarea
                    id="checkout-7j9-optional-comments"
                    placeholder="Add any additional comments"
                    class="resize-none"
                  />
                </Field>
              </FieldGroup>
            </FieldSet>
            <Field orientation="horizontal">
              <Button type="submit">
                Submit
              </Button>
              <Button variant="outline" type="button">
                Cancel
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </div>`,
  }),
};

export const InputExample: Story = {
  name: 'Input',
  render: () => ({
    components: { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet, Input },
    template: `
      <div class="w-full max-w-md">
        <FieldSet>
          <FieldGroup>
            <Field>
              <FieldLabel for="username">
                Username
              </FieldLabel>
              <Input id="username" type="text" placeholder="Max Leiter" />
              <FieldDescription>
                Choose a unique username for your account.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel for="password">
                Password
              </FieldLabel>
              <FieldDescription>
                Must be at least 8 characters long.
              </FieldDescription>
              <Input id="password" type="password" placeholder="********" />
            </Field>
          </FieldGroup>
        </FieldSet>
      </div>`,
  }),
};

export const TextareaExample: Story = {
  name: 'Textarea',
  render: () => ({
    components: { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet, Textarea },
    template: `
      <div class="w-full max-w-md">
        <FieldSet>
          <FieldGroup>
            <Field>
              <FieldLabel for="feedback">
                Feedback
              </FieldLabel>
              <Textarea
                id="feedback"
                placeholder="Your feedback helps us improve..."
                :rows="4"
              />
              <FieldDescription>
                Share your thoughts about our service.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </FieldSet>
      </div>`,
  }),
};

export const SelectExample: Story = {
  name: 'Select',
  render: () => ({
    components: {
      Field,
      FieldDescription,
      FieldLabel,
      Select,
      SelectContent,
      SelectItem,
      SelectTrigger,
      SelectValue,
    },
    template: `
      <div class="w-full max-w-md">
        <Field>
          <FieldLabel>Department</FieldLabel>
          <Select>
            <SelectTrigger>
              <SelectValue placeholder="Choose department" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="engineering">
                Engineering
              </SelectItem>
              <SelectItem value="design">
                Design
              </SelectItem>
              <SelectItem value="marketing">
                Marketing
              </SelectItem>
              <SelectItem value="sales">
                Sales
              </SelectItem>
              <SelectItem value="support">
                Customer Support
              </SelectItem>
              <SelectItem value="hr">
                Human Resources
              </SelectItem>
              <SelectItem value="finance">
                Finance
              </SelectItem>
              <SelectItem value="operations">
                Operations
              </SelectItem>
            </SelectContent>
          </Select>
          <FieldDescription>
            Select your department or area of work.
          </FieldDescription>
        </Field>
      </div>`,
  }),
};

export const SliderExample: Story = {
  name: 'Slider',
  render: () => ({
    components: { Field, FieldDescription, FieldTitle, Slider },
    setup() {
      const value = ref([200, 800]);

      return { value };
    },
    template: `
      <div class="w-full max-w-md">
        <Field>
          <FieldTitle>Price Range</FieldTitle>
          <FieldDescription>
            Set your budget range ($
            <span class="font-medium tabular-nums">{{ value[0] }}</span> -
            <span class="font-medium tabular-nums">{{ value[1] }}</span>).
          </FieldDescription>
          <Slider
            v-model="value"
            :max="1000"
            :min="0"
            :step="10"
            class="mt-2 w-full"
            aria-label="Price Range"
          />
        </Field>
      </div>`,
  }),
};

export const Fieldset: Story = {
  render: () => ({
    components: { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet, Input },
    template: `
      <div class="w-full max-w-md space-y-6">
        <FieldSet>
          <FieldLegend>Address Information</FieldLegend>
          <FieldDescription>
            We need your address to deliver your order.
          </FieldDescription>
          <FieldGroup>
            <Field>
              <FieldLabel for="street">
                Street Address
              </FieldLabel>
              <Input id="street" type="text" placeholder="123 Main St" />
            </Field>
            <div class="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel for="city">
                  City
                </FieldLabel>
                <Input id="city" type="text" placeholder="New York" />
              </Field>
              <Field>
                <FieldLabel for="zip">
                  Postal Code
                </FieldLabel>
                <Input id="zip" type="text" placeholder="90502" />
              </Field>
            </div>
          </FieldGroup>
        </FieldSet>
      </div>`,
  }),
};

export const CheckboxExample: Story = {
  name: 'Checkbox',
  render: () => ({
    components: {
      Checkbox,
      Field,
      FieldContent,
      FieldDescription,
      FieldGroup,
      FieldLabel,
      FieldLegend,
      FieldSeparator,
      FieldSet,
    },
    template: `
      <div class="w-full max-w-md">
        <FieldGroup>
          <FieldSet>
            <FieldLegend variant="label">
              Show these items on the desktop
            </FieldLegend>
            <FieldDescription>
              Select the items you want to show on the desktop.
            </FieldDescription>
            <FieldGroup class="gap-3">
              <Field orientation="horizontal">
                <Checkbox id="finder-pref-9k2-hard-disks-ljj" />
                <FieldLabel
                  for="finder-pref-9k2-hard-disks-ljj"
                  class="font-normal"
                  :default-value="true"
                >
                  Hard disks
                </FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="finder-pref-9k2-external-disks-1yg" />
                <FieldLabel
                  for="finder-pref-9k2-external-disks-1yg"
                  class="font-normal"
                >
                  External disks
                </FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="finder-pref-9k2-cds-dvds-fzt" />
                <FieldLabel
                  for="finder-pref-9k2-cds-dvds-fzt"
                  class="font-normal"
                >
                  CDs, DVDs, and iPods
                </FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="finder-pref-9k2-connected-servers-6l2" />
                <FieldLabel
                  for="finder-pref-9k2-connected-servers-6l2"
                  class="font-normal"
                >
                  Connected servers
                </FieldLabel>
              </Field>
            </FieldGroup>
          </FieldSet>
          <FieldSeparator />
          <Field orientation="horizontal">
            <Checkbox id="finder-pref-9k2-sync-folders-nep" :default-value="true" />
            <FieldContent>
              <FieldLabel for="finder-pref-9k2-sync-folders-nep">
                Sync Desktop & Documents folders
              </FieldLabel>
              <FieldDescription>
                Your Desktop & Documents folders are being synced with iCloud
                Drive. You can access them from other devices.
              </FieldDescription>
            </FieldContent>
          </Field>
        </FieldGroup>
      </div>`,
  }),
};

export const Radio: Story = {
  render: () => ({
    components: { Field, FieldDescription, FieldLabel, FieldSet, RadioGroup, RadioGroupItem },
    template: `
      <div class="w-full max-w-md">
        <FieldSet>
          <FieldLabel>Subscription Plan</FieldLabel>
          <FieldDescription>
            Yearly and lifetime plans offer significant savings.
          </FieldDescription>
          <RadioGroup defaultvalue="monthly">
            <Field orientation="horizontal">
              <RadioGroupItem id="plan-monthly" value="monthly" />
              <FieldLabel for="plan-monthly" class="font-normal">
                Monthly ($9.99/month)
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <RadioGroupItem id="plan-yearly" value="yearly" />
              <FieldLabel for="plan-yearly" class="font-normal">
                Yearly ($99.99/year)
              </FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <RadioGroupItem id="plan-lifetime" value="lifetime" />
              <FieldLabel for="plan-lifetime" class="font-normal">
                Lifetime ($299.99)
              </FieldLabel>
            </Field>
          </RadioGroup>
        </FieldSet>
      </div>`,
  }),
};

export const SwitchExample: Story = {
  name: 'Switch',
  render: () => ({
    components: { Field, FieldContent, FieldDescription, FieldLabel, Switch },
    template: `
      <div class="w-full max-w-md">
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel for="2fa">
              Multi-factor authentication
            </FieldLabel>
            <FieldDescription>
              Enable multi-factor authentication. If you do not have a two-factor
              device, you can use a one-time code sent to your email.
            </FieldDescription>
          </FieldContent>
          <Switch id="2fa" />
        </Field>
      </div>`,
  }),
};

/**
 * Wrap `Field` components inside `FieldLabel` to create selectable field groups. This works with `RadioItem`, `Checkbox` and `Switch` components.
 */
export const ChoiceCard: Story = {
  render: () => ({
    components: {
      Field,
      FieldContent,
      FieldDescription,
      FieldGroup,
      FieldLabel,
      FieldSet,
      FieldTitle,
      RadioGroup,
      RadioGroupItem,
    },
    template: `
      <div class="w-full max-w-md">
        <FieldGroup>
          <FieldSet>
            <FieldLabel for="compute-environment-p8w">
              Compute Environment
            </FieldLabel>
            <FieldDescription>
              Select the compute environment for your cluster.
            </FieldDescription>
            <RadioGroup default-value="kubernetes">
              <FieldLabel for="kubernetes-r2h">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>Kubernetes</FieldTitle>
                    <FieldDescription>
                      Run GPU workloads on a K8s configured cluster.
                    </FieldDescription>
                  </FieldContent>
                  <RadioGroupItem id="kubernetes-r2h" value="kubernetes" />
                </Field>
              </FieldLabel>
              <FieldLabel for="vm-z4k">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>Virtual Machine</FieldTitle>
                    <FieldDescription>
                      Access a VM configured cluster to run GPU workloads.
                    </FieldDescription>
                  </FieldContent>
                  <RadioGroupItem id="vm-z4k" value="vm" />
                </Field>
              </FieldLabel>
            </RadioGroup>
          </FieldSet>
        </FieldGroup>
      </div>`,
  }),
};

/**
 * Stack `Field` components with `FieldGroup`. Add `FieldSeparator` to divide them.
 */
export const FieldGroupExample: Story = {
  name: 'Field Group',
  render: () => ({
    components: {
      Checkbox,
      Field,
      FieldDescription,
      FieldGroup,
      FieldLabel,
      FieldSeparator,
      FieldSet,
    },
    template: `
      <div class="w-full max-w-md">
        <FieldGroup>
          <FieldSet>
            <FieldLabel>Responses</FieldLabel>
            <FieldDescription>
              Get notified when ChatGPT responds to requests that take time, like
              research or image generation.
            </FieldDescription>
            <FieldGroup data-slot="checkbox-group">
              <Field orientation="horizontal">
                <Checkbox id="push" :default-value="true" disabled />
                <FieldLabel for="push" class="font-normal">
                  Push notifications
                </FieldLabel>
              </Field>
            </FieldGroup>
          </FieldSet>
          <FieldSeparator />
          <FieldSet>
            <FieldLabel>Tasks</FieldLabel>
            <FieldDescription>
              Get notified when tasks you've created have updates.
              <a href="#">Manage tasks</a>
            </FieldDescription>
            <FieldGroup data-slot="checkbox-group">
              <Field orientation="horizontal">
                <Checkbox id="push-tasks" />
                <FieldLabel for="push-tasks" class="font-normal">
                  Push notifications
                </FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="email-tasks" />
                <FieldLabel for="email-tasks" class="font-normal">
                  Email notifications
                </FieldLabel>
              </Field>
            </FieldGroup>
          </FieldSet>
        </FieldGroup>
      </div>`,
  }),
};

/**
 * If you are in tailwindcss v3 you need to install [`@tailwindcss/container-queries`](https://github.com/tailwindlabs/tailwindcss-container-queries)
 *
 * - **Vertical fields:** Default orientation stacks label, control, and helper text—ideal for mobile-first layouts.
 * - **Horizontal fields:** Set `orientation="horizontal"` on `Field` to align the label and control side-by-side. Pair with `FieldContent` to keep descriptions aligned.
 * - **Responsive fields:** Set `orientation="responsive"` for automatic column layouts inside container-aware parents. Apply `@container/field-group` classes on `FieldGroup` to switch orientations at specific breakpoints.
 */
export const ResponsiveLayout: Story = {
  render: () => ({
    components: {
      Button,
      Field,
      FieldContent,
      FieldDescription,
      FieldGroup,
      FieldLabel,
      FieldLegend,
      FieldSeparator,
      FieldSet,
      Input,
      Textarea,
    },
    template: `
      <div class="w-full max-w-4xl">
        <form>
          <FieldSet>
            <FieldLegend>Profile</FieldLegend>
            <FieldDescription>Fill in your profile information.</FieldDescription>
            <FieldSeparator />
            <FieldGroup>
              <Field orientation="responsive">
                <FieldContent>
                  <FieldLabel for="name">
                    Name
                  </FieldLabel>
                  <FieldDescription>
                    Provide your full name for identification
                  </FieldDescription>
                </FieldContent>
                <Input id="name" placeholder="Evil Rabbit" required />
              </Field>
              <FieldSeparator />
              <Field orientation="responsive">
                <FieldContent>
                  <FieldLabel for="lastName">
                    Message
                  </FieldLabel>
                  <FieldDescription>
                    You can write your message here. Keep it short, preferably
                    under 100 characters.
                  </FieldDescription>
                </FieldContent>
                <Textarea
                  id="message"
                  placeholder="Hello, world!"
                  required
                  class="min-h-[100px] resize-none sm:min-w-[300px]"
                />
              </Field>
              <FieldSeparator />
              <Field orientation="responsive">
                <Button type="submit">
                  Submit
                </Button>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </Field>
            </FieldGroup>
          </FieldSet>
        </form>
      </div>`,
  }),
};
