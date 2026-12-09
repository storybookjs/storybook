import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

/**
 * Building forms with VeeValidate and Zod.
 *
 * The Form component is an abstraction over the `vee-validate` library. Going forward, we recommend using the [`<Field />`](/docs/components/field) component to build forms. See the [Form](/docs/forms) documentation for more information.
 *
 * Forms are tricky. They are one of the most common things you'll build in a web application, but also one of the most complex.
 *
 * Well-designed HTML forms are:
 *
 * - Well-structured and semantically correct.
 * - Easy to use and navigate (keyboard).
 * - Accessible with ARIA attributes and proper labels.
 * - Has support for client and server side validation.
 * - Well-styled and consistent with the rest of the application.
 *
 * In this guide, we will take a look at building forms with [`vee-validate`](https://vee-validate.logaretm.com/v4/) and [`zod`](https://zod.dev). We're going to use a `<FormField>` component to compose accessible forms using Reka UI components.
 */
const meta = {
  title: 'Components/Form',
  component: FormItem,
} satisfies Meta<typeof FormItem>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * That's it. You now have a fully accessible form that is type-safe with client-side validation.
 */
export const Done: Story = {
  render: () => ({
    components: {
      Button,
      FormControl,
      FormDescription,
      FormField,
      FormItem,
      FormLabel,
      FormMessage,
      Input,
    },
    setup() {
      const formSchema = toTypedSchema(
        z.object({
          username: z.string().min(2, {
            message: 'Username must be at least 2 characters.',
          }),
        })
      );

      const form = useForm({
        validationSchema: formSchema,
      });

      const onSubmit = form.handleSubmit((values) => {
        console.log('Form submitted!', values);
      });

      return { onSubmit };
    },
    template: `
      <form class="w-2/3 space-y-6" @submit="onSubmit">
        <FormField v-slot="{ componentField }" name="username">
          <FormItem>
            <FormLabel>Username</FormLabel>
            <FormControl>
              <Input type="text" placeholder="shadcn" v-bind="componentField" />
            </FormControl>
            <FormDescription>
              This is your public display name.
            </FormDescription>
            <FormMessage />
          </FormItem>
        </FormField>
        <Button type="submit">
          Submit
        </Button>
      </form>`,
  }),
};
