import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { BookUser, Check, Circle, CreditCard, Dot, Truck } from '@lucide/vue';
import { toTypedSchema } from '@vee-validate/zod';
import { Field as VeeField, Form as VeeForm } from 'vee-validate';
import { h, ref } from 'vue';
import { toast } from 'vue-sonner';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from '@/components/ui/stepper';

/** A set of steps that are used to indicate progress through a multi-step process. */
const meta = {
  title: 'Components/Stepper',
  component: Stepper,
} satisfies Meta<typeof Stepper>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      BookUser,
      CreditCard,
      Truck,
      Stepper,
      StepperDescription,
      StepperIndicator,
      StepperItem,
      StepperSeparator,
      StepperTitle,
      StepperTrigger,
    },
    template: `
      <Stepper class="flex w-10/12 items-start gap-2">
        <StepperItem
          :step="1"
          class="relative flex w-full flex-col items-center justify-center"
        >
          <StepperTrigger>
            <StepperIndicator v-slot="{ step }" class="bg-muted">
              <template v-if="BookUser">
                <BookUser class="w-4 h-4" />
              </template>
              <span v-else>{{ step }}</span>
            </StepperIndicator>
          </StepperTrigger>
          <StepperSeparator

            class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />
          <div class="flex flex-col items-center">
            <StepperTitle>
              Address
            </StepperTitle>
            <StepperDescription>
              Add your address
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          :step="2"
          class="relative flex w-full flex-col items-center justify-center"
        >
          <StepperTrigger>
            <StepperIndicator v-slot="{ step }" class="bg-muted">
              <template v-if="Truck">
                <Truck class="w-4 h-4" />
              </template>
              <span v-else>{{ step }}</span>
            </StepperIndicator>
          </StepperTrigger>
          <StepperSeparator

            class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />
          <div class="flex flex-col items-center">
            <StepperTitle>
              Shipping
            </StepperTitle>
            <StepperDescription>
              Set your preferred
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          :step="3"
          class="relative flex w-full flex-col items-center justify-center"
        >
          <StepperTrigger>
            <StepperIndicator v-slot="{ step }" class="bg-muted">
              <template v-if="CreditCard">
                <CreditCard class="w-4 h-4" />
              </template>
              <span v-else>{{ step }}</span>
            </StepperIndicator>
          </StepperTrigger>
          <StepperSeparator

            class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />
          <div class="flex flex-col items-center">
            <StepperTitle>
              Payment
            </StepperTitle>
            <StepperDescription>
              Add any payment
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          :step="4"
          class="relative flex w-full flex-col items-center justify-center"
        >
          <StepperTrigger>
            <StepperIndicator v-slot="{ step }" class="bg-muted">
              <template v-if="undefined">
                <component class="w-4 h-4" />
              </template>
              <span v-else>{{ step }}</span>
            </StepperIndicator>
          </StepperTrigger>
          <div class="flex flex-col items-center">
            <StepperTitle>
              Checkout
            </StepperTitle>
            <StepperDescription>
              Confirm your order
            </StepperDescription>
          </div>
        </StepperItem>
      </Stepper>`,
  }),
};

export const Horizontal: Story = {
  render: () => ({
    components: {
      Check,
      Circle,
      Dot,
      Button,
      Stepper,
      StepperDescription,
      StepperItem,
      StepperSeparator,
      StepperTitle,
      StepperTrigger,
    },
    template: `
      <Stepper class="flex w-full items-start gap-2">
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full flex-col items-center justify-center"
          :step="1"
        >
          <StepperSeparator

            class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="mt-5 flex flex-col items-center text-center">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Your details
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              Provide your name and email
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full flex-col items-center justify-center"
          :step="2"
        >
          <StepperSeparator

            class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="mt-5 flex flex-col items-center text-center">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Company details
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              A few details about your company
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full flex-col items-center justify-center"
          :step="3"
        >

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="mt-5 flex flex-col items-center text-center">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Invite your team
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              Start collaborating with your team
            </StepperDescription>
          </div>
        </StepperItem>
      </Stepper>`,
  }),
};

export const Vertical: Story = {
  render: () => ({
    components: {
      Check,
      Circle,
      Dot,
      Button,
      Stepper,
      StepperDescription,
      StepperItem,
      StepperSeparator,
      StepperTitle,
      StepperTrigger,
    },
    template: `
      <Stepper orientation="vertical" class="mx-auto flex w-full max-w-md flex-col justify-start gap-10">
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full items-start gap-6"
          :step="1"
        >
          <StepperSeparator

            class="absolute left-[18px] top-[38px] block h-[105%] w-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="flex flex-col gap-1">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Your details
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              Provide your name and email address. We will use this information to create your account
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full items-start gap-6"
          :step="2"
        >
          <StepperSeparator

            class="absolute left-[18px] top-[38px] block h-[105%] w-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
          />

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="flex flex-col gap-1">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Company details
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              A few details about your company will help us personalize your experience
            </StepperDescription>
          </div>
        </StepperItem>
        <StepperItem
          v-slot="{ state }"
          class="relative flex w-full items-start gap-6"
          :step="3"
        >

          <StepperTrigger as-child>
            <Button
              :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
              size="icon"
              class="z-10 rounded-full shrink-0"
              :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
            >
              <Check v-if="state === 'completed'" class="size-5" />
              <Circle v-if="state === 'active'" />
              <Dot v-if="state === 'inactive'" />
            </Button>
          </StepperTrigger>

          <div class="flex flex-col gap-1">
            <StepperTitle
              :class="[state === 'active' && 'text-primary']"
              class="text-sm font-semibold transition lg:text-base"
            >
              Invite your team
            </StepperTitle>
            <StepperDescription
              :class="[state === 'active' && 'text-primary']"
              class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
            >
              Start collaborating with your team by inviting them to join your account. You can skip this step and invite them later
            </StepperDescription>
          </div>
        </StepperItem>
      </Stepper>`,
  }),
};

export const Form: Story = {
  render: () => ({
    components: {
      Check,
      Circle,
      Dot,
      VeeField,
      VeeForm,
      Button,
      Field,
      FieldError,
      FieldGroup,
      FieldLabel,
      Input,
      Select,
      SelectContent,
      SelectGroup,
      SelectItem,
      SelectTrigger,
      SelectValue,
      Stepper,
      StepperDescription,
      StepperItem,
      StepperSeparator,
      StepperTitle,
      StepperTrigger,
    },
    setup() {
      const formSchema = [
        z.object({
          fullName: z.string(),
          email: z.string().email(),
        }),
        z
          .object({
            password: z.string().min(2).max(50),
            confirmPassword: z.string(),
          })
          .refine(
            (values) => {
              return values.password === values.confirmPassword;
            },
            {
              message: 'Passwords must match!',
              path: ['confirmPassword'],
            }
          ),
        z.object({
          favoriteDrink: z.union([z.literal('coffee'), z.literal('tea'), z.literal('soda')]),
        }),
      ];

      const stepIndex = ref(1);

      function onSubmit(values: any) {
        toast('You submitted the following values:', {
          description: h(
            'pre',
            { class: 'mt-2 w-[320px] rounded-md bg-neutral-950 p-4' },
            h('code', { class: 'text-white' }, JSON.stringify(values, null, 2))
          ),
        });
      }

      return { formSchema, stepIndex, onSubmit, toTypedSchema };
    },
    template: `
      <VeeForm
        v-slot="{ meta, values, validate }"
        as="" keep-values :validation-schema="toTypedSchema(formSchema[stepIndex - 1])"
      >
        <Stepper v-slot="{ isNextDisabled, isPrevDisabled, nextStep, prevStep, modelValue }" v-model="stepIndex" class="block w-full">
          <form
            @submit="e => { e.preventDefault(); validate(); if (stepIndex === 3 && meta.valid) { onSubmit(values); } }"
          >
            <div class="flex w-full flex-start gap-2">
              <StepperItem
                v-slot="{ state }"
                class="relative flex w-full flex-col items-center justify-center"
                :step="1"
              >
                <StepperSeparator

                  class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
                />

                <StepperTrigger as-child>
                  <Button
                    :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
                    size="icon"
                    class="z-10 rounded-full shrink-0"
                    :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
                    :disabled="state !== 'completed' && 0 >= (modelValue || 0) && !meta.valid"
                  >
                    <Check v-if="state === 'completed'" class="size-5" />
                    <Circle v-if="state === 'active'" />
                    <Dot v-if="state === 'inactive'" />
                  </Button>
                </StepperTrigger>

                <div class="mt-5 flex flex-col items-center text-center">
                  <StepperTitle
                    :class="[state === 'active' && 'text-primary']"
                    class="text-sm font-semibold transition lg:text-base"
                  >
                    Your details
                  </StepperTitle>
                  <StepperDescription
                    :class="[state === 'active' && 'text-primary']"
                    class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
                  >
                    Provide your name and email
                  </StepperDescription>
                </div>
              </StepperItem>
              <StepperItem
                v-slot="{ state }"
                class="relative flex w-full flex-col items-center justify-center"
                :step="2"
              >
                <StepperSeparator

                  class="absolute left-[calc(50%+20px)] right-[calc(-50%+10px)] top-5 block h-0.5 shrink-0 rounded-full bg-muted group-data-[state=completed]:bg-primary"
                />

                <StepperTrigger as-child>
                  <Button
                    :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
                    size="icon"
                    class="z-10 rounded-full shrink-0"
                    :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
                    :disabled="state !== 'completed' && 1 >= (modelValue || 0) && !meta.valid"
                  >
                    <Check v-if="state === 'completed'" class="size-5" />
                    <Circle v-if="state === 'active'" />
                    <Dot v-if="state === 'inactive'" />
                  </Button>
                </StepperTrigger>

                <div class="mt-5 flex flex-col items-center text-center">
                  <StepperTitle
                    :class="[state === 'active' && 'text-primary']"
                    class="text-sm font-semibold transition lg:text-base"
                  >
                    Your password
                  </StepperTitle>
                  <StepperDescription
                    :class="[state === 'active' && 'text-primary']"
                    class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
                  >
                    Choose a password
                  </StepperDescription>
                </div>
              </StepperItem>
              <StepperItem
                v-slot="{ state }"
                class="relative flex w-full flex-col items-center justify-center"
                :step="3"
              >

                <StepperTrigger as-child>
                  <Button
                    :variant="state === 'completed' || state === 'active' ? 'default' : 'outline'"
                    size="icon"
                    class="z-10 rounded-full shrink-0"
                    :class="[state === 'active' && 'ring-2 ring-ring ring-offset-2 ring-offset-background']"
                    :disabled="state !== 'completed' && 2 >= (modelValue || 0) && !meta.valid"
                  >
                    <Check v-if="state === 'completed'" class="size-5" />
                    <Circle v-if="state === 'active'" />
                    <Dot v-if="state === 'inactive'" />
                  </Button>
                </StepperTrigger>

                <div class="mt-5 flex flex-col items-center text-center">
                  <StepperTitle
                    :class="[state === 'active' && 'text-primary']"
                    class="text-sm font-semibold transition lg:text-base"
                  >
                    Your Favorite Drink
                  </StepperTitle>
                  <StepperDescription
                    :class="[state === 'active' && 'text-primary']"
                    class="sr-only text-xs text-muted-foreground transition md:not-sr-only lg:text-sm"
                  >
                    Choose a drink
                  </StepperDescription>
                </div>
              </StepperItem>
            </div>

            <FieldGroup class="mt-4">
              <template v-if="stepIndex === 1">
                <VeeField v-slot="{ componentField, errors }" name="fullName">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="form-stepper-fullName">
                      Full Name
                    </FieldLabel>
                    <Input
                      id="form-stepper-fullName"
                      v-bind="componentField"
                      type="text"
                      :aria-invalid="!!errors.length"
                    />
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>

                <VeeField v-slot="{ componentField, errors }" name="email">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="form-stepper-email">
                      Email
                    </FieldLabel>
                    <Input
                      id="form-stepper-email"
                      v-bind="componentField"
                      type="email"
                      :aria-invalid="!!errors.length"
                    />
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>
              </template>

              <template v-if="stepIndex === 2">
                <VeeField v-slot="{ componentField, errors }" name="password">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="form-stepper-password">
                      Password
                    </FieldLabel>
                    <Input
                      id="form-stepper-password"
                      v-bind="componentField"
                      type="password"
                      :aria-invalid="!!errors.length"
                    />
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>

                <VeeField v-slot="{ componentField, errors }" name="confirmPassword">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="form-stepper-confirmPassword">
                      Confirm Password
                    </FieldLabel>
                    <Input
                      id="form-stepper-confirmPassword"
                      v-bind="componentField"
                      type="password"
                      :aria-invalid="!!errors.length"
                    />
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>
              </template>

              <template v-if="stepIndex === 3">
                <VeeField v-slot="{ componentField, errors }" name="favoriteDrink">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="form-stepper-favoriteDrink">
                      Drink
                    </FieldLabel>
                    <Select v-bind="componentField">
                      <SelectTrigger
                        id="form-stepper-favoriteDrink"
                        class="w-full!"
                        :aria-invalid="!!errors.length"
                      >
                        <SelectValue placeholder="Select a drink" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="coffee">
                            Coffee
                          </SelectItem>
                          <SelectItem value="tea">
                            Tea
                          </SelectItem>
                          <SelectItem value="soda">
                            Soda
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>
              </template>
            </FieldGroup>

            <div class="flex items-center justify-between mt-4">
              <Button :disabled="isPrevDisabled" variant="outline" size="sm" @click="prevStep()">
                Back
              </Button>
              <div class="flex items-center gap-3">
                <Button v-if="stepIndex !== 3" :type="meta.valid ? 'button' : 'submit'" :disabled="isNextDisabled" size="sm" @click="meta.valid && nextStep()">
                  Next
                </Button>
                <Button
                  v-if="stepIndex === 3" size="sm" type="submit"
                >
                  Submit
                </Button>
              </div>
            </div>
          </form>
        </Stepper>
      </VeeForm>`,
  }),
};
