import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { toTypedSchema } from '@vee-validate/zod';
import { useForm, Field as VeeField } from 'vee-validate';
import { h } from 'vue';
import { toast } from 'vue-sonner';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import {
  NumberField,
  NumberFieldContent,
  NumberFieldDecrement,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@/components/ui/number-field';

/**
 * A number field allows a user to enter a number and increment or decrement the value using stepper buttons.
 */
const meta = {
  title: 'Components/Number Field',
  component: NumberField,
} satisfies Meta<typeof NumberField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Label,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    template: `
      <NumberField id="age" :default-value="18" :min="0">
        <Label for="age">Age</Label>
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>`,
  }),
};

export const Disabled: Story = {
  render: () => ({
    components: {
      Label,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    template: `
      <NumberField id="age-disabled" :default-value="18" disabled>
        <Label for="age-disabled">Age</Label>
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>`,
  }),
};

export const Decimal: Story = {
  render: () => ({
    components: {
      Label,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    template: `
      <NumberField
        id="number"
        :default-value="5"
        :format-options="{
          signDisplay: 'exceptZero',
          minimumFractionDigits: 1,
        }"
      >
        <Label for="number">Number</Label>
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>`,
  }),
};

export const Percentage: Story = {
  render: () => ({
    components: {
      Label,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    template: `
      <NumberField
        id="percent"
        :default-value="0.05"
        :step="0.01"
        :format-options="{
          style: 'percent',
        }"
      >
        <Label for="percent">Percent</Label>
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>`,
  }),
};

export const Currency: Story = {
  render: () => ({
    components: {
      Label,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    template: `
      <NumberField
        id="balance"
        :default-value="1500"
        :format-options="{
          style: 'currency',
          currency: 'EUR',
          currencyDisplay: 'code',
          currencySign: 'accounting',
        }"
      >
        <Label for="balance">Balance</Label>
        <NumberFieldContent>
          <NumberFieldDecrement />
          <NumberFieldInput />
          <NumberFieldIncrement />
        </NumberFieldContent>
      </NumberField>`,
  }),
};

export const Form: Story = {
  render: () => ({
    components: {
      VeeField,
      Button,
      Field,
      FieldDescription,
      FieldError,
      FieldLabel,
      NumberField,
      NumberFieldContent,
      NumberFieldDecrement,
      NumberFieldIncrement,
      NumberFieldInput,
    },
    setup() {
      const formSchema = toTypedSchema(
        z.object({
          payment: z
            .number()
            .min(10, 'Min 10 euros to send payment')
            .max(5000, 'Max 5000 euros to send payment'),
        })
      );

      const { handleSubmit, setFieldValue } = useForm({
        validationSchema: formSchema,
        initialValues: {
          payment: 10,
        },
      });

      const onSubmit = handleSubmit((values) => {
        toast('You submitted the following values:', {
          description: h(
            'pre',
            { class: 'mt-2 w-[320px] rounded-md bg-neutral-950 p-4' },
            h('code', { class: 'text-white' }, JSON.stringify(values, null, 2))
          ),
        });
      });

      return { setFieldValue, onSubmit };
    },
    template: `
      <form class="w-2/3 space-y-6" @submit="onSubmit">
        <VeeField v-slot="{ value, errors }" name="payment">
          <Field class="w-[300px]" :data-invalid="!!errors.length">
            <FieldLabel for="payment">
              Payment
            </FieldLabel>
            <NumberField
              class="gap-2"
              :min="0"
              :format-options="{
                style: 'currency',
                currency: 'EUR',
                currencyDisplay: 'code',
                currencySign: 'accounting',
              }"
              :model-value="value"
              @update:model-value="(v) => {
                if (v) {
                  setFieldValue('payment', v)
                }
                else {
                  setFieldValue('payment', undefined)
                }
              }"
            >
              <NumberFieldContent>
                <NumberFieldDecrement />
                <NumberFieldInput />
                <NumberFieldIncrement />
              </NumberFieldContent>
            </NumberField>
            <FieldDescription>
              Enter value between 10 and 5000.
            </FieldDescription>
            <FieldError v-if="errors.length" :errors="errors" />
          </Field>
        </VeeField>
        <Button type="submit">
          Submit
        </Button>
      </form>`,
  }),
};
