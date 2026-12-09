import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { toTypedSchema } from '@vee-validate/zod';
import { useForm, Field as VeeField } from 'vee-validate';
import { h } from 'vue';
import { toast } from 'vue-sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@/components/ui/native-select';

/**
 * A styled native HTML select element with consistent design system integration.
 *
 * For a styled select component, see the [Select](/docs/components/select) component.
 */
const meta = {
  title: 'Components/Native Select',
  component: NativeSelect,
} satisfies Meta<typeof NativeSelect>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { NativeSelect, NativeSelectOption },
    template: `
      <NativeSelect>
        <NativeSelectOption value="">
          Select status
        </NativeSelectOption>
        <NativeSelectOption value="todo">
          Todo
        </NativeSelectOption>
        <NativeSelectOption value="in-progress">
          In Progress
        </NativeSelectOption>
        <NativeSelectOption value="done">
          Done
        </NativeSelectOption>
        <NativeSelectOption value="cancelled">
          Cancelled
        </NativeSelectOption>
      </NativeSelect>`,
  }),
};

/**
 * Organize options using `NativeSelectOptGroup` for better categorization.
 *
 * ```vue showLineNumbers
 * <template>
 *   <NativeSelect>
 *     <NativeSelectOption value="">
 *       Select a food
 *     </NativeSelectOption>
 *     <NativeSelectOptGroup label="Fruits">
 *       <NativeSelectOption value="apple">
 *         Apple
 *       </NativeSelectOption>
 *       <NativeSelectOption value="banana">
 *         Banana
 *       </NativeSelectOption>
 *       <NativeSelectOption value="blueberry">
 *         Blueberry
 *       </NativeSelectOption>
 *     </NativeSelectOptGroup>
 *     <NativeSelectOptGroup label="Vegetables">
 *       <NativeSelectOption value="carrot">
 *         Carrot
 *       </NativeSelectOption>
 *       <NativeSelectOption value="broccoli">
 *         Broccoli
 *       </NativeSelectOption>
 *       <NativeSelectOption value="spinach">
 *         Spinach
 *       </NativeSelectOption>
 *     </NativeSelectOptGroup>
 *   </NativeSelect>
 * </template>
 * ```
 */
export const WithGroups: Story = {
  render: () => ({
    components: { NativeSelect, NativeSelectOptGroup, NativeSelectOption },
    template: `
      <NativeSelect>
        <NativeSelectOption value="">
          Select department
        </NativeSelectOption>
        <NativeSelectOptGroup label="Engineering">
          <NativeSelectOption value="frontend">
            Frontend
          </NativeSelectOption>
          <NativeSelectOption value="backend">
            Backend
          </NativeSelectOption>
          <NativeSelectOption value="devops">
            DevOps
          </NativeSelectOption>
        </NativeSelectOptGroup>
        <NativeSelectOptGroup label="Sales">
          <NativeSelectOption value="sales-rep">
            Sales Rep
          </NativeSelectOption>
          <NativeSelectOption value="account-manager">
            Account Manager
          </NativeSelectOption>
          <NativeSelectOption value="sales-director">
            Sales Director
          </NativeSelectOption>
        </NativeSelectOptGroup>
        <NativeSelectOptGroup label="Operations">
          <NativeSelectOption value="support">
            Customer Support
          </NativeSelectOption>
          <NativeSelectOption value="product-manager">
            Product Manager
          </NativeSelectOption>
          <NativeSelectOption value="ops-manager">
            Operations Manager
          </NativeSelectOption>
        </NativeSelectOptGroup>
      </NativeSelect>`,
  }),
};

/**
 * Disable individual options or the entire select component.
 */
export const DisabledState: Story = {
  render: () => ({
    components: { NativeSelect, NativeSelectOption },
    template: `
      <NativeSelect disabled>
        <NativeSelectOption value="">
          Select priority
        </NativeSelectOption>
        <NativeSelectOption value="low">
          Low
        </NativeSelectOption>
        <NativeSelectOption value="medium">
          Medium
        </NativeSelectOption>
        <NativeSelectOption value="high">
          High
        </NativeSelectOption>
        <NativeSelectOption value="critical">
          Critical
        </NativeSelectOption>
      </NativeSelect>`,
  }),
};

/**
 * Show validation errors with the `aria-invalid` attribute and error styling.
 *
 * ```vue showLineNumbers
 * <template>
 *   <NativeSelect aria-invalid="true">
 *     <NativeSelectOption value="">
 *       Select a country
 *     </NativeSelectOption>
 *     <NativeSelectOption value="us">
 *       United States
 *     </NativeSelectOption>
 *     <NativeSelectOption value="uk">
 *       United Kingdom
 *     </NativeSelectOption>
 *     <NativeSelectOption value="ca">
 *       Canada
 *     </NativeSelectOption>
 *   </NativeSelect>
 * </template>
 * ```
 */
export const InvalidState: Story = {
  render: () => ({
    components: { NativeSelect, NativeSelectOption },
    template: `
      <NativeSelect aria-invalid="true">
        <NativeSelectOption value="">
          Select role
        </NativeSelectOption>
        <NativeSelectOption value="admin">
          Admin
        </NativeSelectOption>
        <NativeSelectOption value="editor">
          Editor
        </NativeSelectOption>
        <NativeSelectOption value="viewer">
          Viewer
        </NativeSelectOption>
        <NativeSelectOption value="guest">
          Guest
        </NativeSelectOption>
      </NativeSelect>`,
  }),
};

/**
 * Use with form libraries like VeeValidate for controlled components.
 */
export const FormIntegration: Story = {
  render: () => ({
    components: {
      VeeField,
      Button,
      Field,
      FieldDescription,
      FieldError,
      FieldGroup,
      FieldLabel,
      NativeSelect,
      NativeSelectOption,
    },
    setup() {
      const formSchema = toTypedSchema(
        z.object({
          country: z.string().min(2, {
            message: 'Select a country.',
          }),
        })
      );

      const form = useForm({
        validationSchema: formSchema,
      });

      const onSubmit = form.handleSubmit((values) => {
        console.log('Form submitted!', values);
        toast('You submitted the following values:', {
          description: h(
            'pre',
            { class: 'mt-2 rounded-md bg-neutral-900 p-4 w-full' },
            h('code', { class: 'text-code-foreground' }, JSON.stringify(values, null, 2))
          ),
        });
      });

      return { onSubmit };
    },
    template: `
      <form class="w-full max-w-sm" @submit="onSubmit">
        <FieldGroup>
          <VeeField v-slot="{ componentField, errors }" name="country">
            <Field :data-invalid="!!errors.length">
              <FieldLabel for="form-native-select-country">
                Country
              </FieldLabel>
              <NativeSelect
                id="form-native-select-country"
                v-bind="componentField"
                :aria-invalid="!!errors.length"
              >
                <NativeSelectOption value="">
                  Select a country
                </NativeSelectOption>
                <NativeSelectOption value="us">
                  United States
                </NativeSelectOption>
                <NativeSelectOption value="uk">
                  United Kingdom
                </NativeSelectOption>
                <NativeSelectOption value="ca">
                  Canada
                </NativeSelectOption>
              </NativeSelect>
              <FieldDescription>
                Select a country
              </FieldDescription>
              <FieldError v-if="errors.length" :errors="errors" />
            </Field>
          </VeeField>

          <Field>
            <Button type="submit" class="w-full">
              Submit
            </Button>
          </Field>
        </FieldGroup>
      </form>`,
  }),
};
