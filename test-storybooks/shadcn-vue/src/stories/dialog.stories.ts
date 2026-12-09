import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { toTypedSchema } from '@vee-validate/zod';
import { useMediaQuery } from '@vueuse/core';
import { Form, Field as VeeField } from 'vee-validate';
import { computed, h, ref } from 'vue';
import { toast } from 'vue-sonner';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * A window overlaid on either the primary window or another dialog window, rendering the content underneath inert.
 */
const meta = {
  title: 'Components/Dialog',
  component: Dialog,
} satisfies Meta<typeof Dialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Button,
      Dialog,
      DialogClose,
      DialogContent,
      DialogDescription,
      DialogFooter,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
      Input,
      Label,
    },
    template: `
      <Dialog>
        <form>
          <DialogTrigger as-child>
            <Button variant="outline">
              Open Dialog
            </Button>
          </DialogTrigger>
          <DialogContent class="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Edit profile</DialogTitle>
              <DialogDescription>
                Make changes to your profile here. Click save when you're
                done.
              </DialogDescription>
            </DialogHeader>
            <div class="grid gap-4">
              <div class="grid gap-3">
                <Label for="name-1">Name</Label>
                <Input id="name-1" name="name" default-value="Pedro Duarte" />
              </div>
              <div class="grid gap-3">
                <Label for="username-1">Username</Label>
                <Input id="username-1" name="username" default-value="@peduarte" />
              </div>
            </div>
            <DialogFooter>
              <DialogClose as-child>
                <Button variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit">
                Save changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </form>
      </Dialog>`,
  }),
};

export const CustomCloseButton: Story = {
  name: 'Custom close button',
  render: () => ({
    components: {
      Button,
      Dialog,
      DialogClose,
      DialogContent,
      DialogDescription,
      DialogFooter,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
      Input,
      Label,
    },
    template: `
      <Dialog>
        <DialogTrigger as-child>
          <Button variant="outline">
            Share
          </Button>
        </DialogTrigger>
        <DialogContent class="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share link</DialogTitle>
            <DialogDescription>
              Anyone who has this link will be able to view this.
            </DialogDescription>
          </DialogHeader>
          <div class="flex items-center gap-2">
            <div class="grid flex-1 gap-2">
              <Label for="link" class="sr-only">
                Link
              </Label>
              <Input
                id="link"
                default-value="https://ui.shadcn.com/docs/installation"
                read-only
              />
            </div>
          </div>
          <DialogFooter class="sm:justify-start">
            <DialogClose as-child>
              <Button type="button" variant="secondary">
                Close
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>`,
  }),
};

/**
 * To keep field value after `Dialog` unmounts
 */
export const DialogWithForm: Story = {
  name: 'Dialog with form',
  render: () => ({
    components: {
      Form,
      VeeField,
      Button,
      Dialog,
      DialogContent,
      DialogDescription,
      DialogFooter,
      DialogHeader,
      DialogTitle,
      DialogTrigger,
      Field,
      FieldDescription,
      FieldError,
      FieldGroup,
      FieldLabel,
      Input,
    },
    setup() {
      const formSchema = toTypedSchema(
        z.object({
          username: z.string().min(2).max(50),
        })
      );

      function onSubmit(values: any) {
        toast('You submitted the following values:', {
          description: h(
            'pre',
            { class: 'mt-2 w-[320px] rounded-md bg-neutral-950 p-4' },
            h('code', { class: 'text-white' }, JSON.stringify(values, null, 2))
          ),
        });
      }

      return { formSchema, onSubmit };
    },
    template: `
      <Form v-slot="{ handleSubmit }" as="" keep-values :validation-schema="formSchema">
        <Dialog>
          <DialogTrigger as-child>
            <Button variant="outline">
              Edit Profile
            </Button>
          </DialogTrigger>
          <DialogContent class="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Edit profile</DialogTitle>
              <DialogDescription>
                Make changes to your profile here. Click save when you're done.
              </DialogDescription>
            </DialogHeader>

            <form id="dialogForm" @submit="handleSubmit($event, onSubmit)">
              <FieldGroup>
                <VeeField v-slot="{ componentField, errors }" name="username">
                  <Field :data-invalid="!!errors.length">
                    <FieldLabel for="username">
                      Username
                    </FieldLabel>
                    <Input id="username" type="text" placeholder="shadcn" v-bind="componentField" />
                    <FieldDescription>
                      This is your public display name.
                    </FieldDescription>
                    <FieldError v-if="errors.length" :errors="errors" />
                  </Field>
                </VeeField>
              </FieldGroup>
            </form>

            <DialogFooter>
              <Button type="submit" form="dialogForm">
                Save changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Form>`,
  }),
};

/**
 * Use a `Drawer` component for smaller viewport sizes and a `Dialog` component otherwise. This can be further made reusable by using slots for various parts of the modal.
 */
export const ResponsiveModalDialogDrawer: Story = {
  name: 'Responsive Modal (Dialog & Drawer)',
  render: () => ({
    components: { Button, Input, Label },
    setup() {
      const isDesktop = useMediaQuery('(min-width: 640px)');

      const Modal = computed(() => ({
        Root: isDesktop.value ? Dialog : Drawer,
        Trigger: isDesktop.value ? DialogTrigger : DrawerTrigger,
        Content: isDesktop.value ? DialogContent : DrawerContent,
        Header: isDesktop.value ? DialogHeader : DrawerHeader,
        Title: isDesktop.value ? DialogTitle : DrawerTitle,
        Description: isDesktop.value ? DialogDescription : DrawerDescription,
        Footer: isDesktop.value ? DialogFooter : DrawerFooter,
        Close: isDesktop.value ? DialogClose : DrawerClose,
      }));

      const open = ref(false);

      return { isDesktop, Modal, open };
    },
    template: `
      <component :is="Modal.Root" v-model:open="open">
        <component :is="Modal.Trigger" as-child>
          <Button variant="outline">
            Open Dialog
          </Button>
        </component>
        <component
          :is="Modal.Content"
          class="sm:max-w-md" :class="[
            { 'px-2 pb-8 *:px-4': !isDesktop },
          ]"
        >
          <component :is="Modal.Header">
            <component :is="Modal.Title">
              Share Link
            </component>
            <component :is="Modal.Description">
              Anyone who has this link will be able to view this.
            </component>
          </component>

          <div class="flex items-center gap-2">
            <div class="grid flex-1 gap-2">
              <Label for="link" class="sr-only">
                Link
              </Label>
              <Input
                id="link"
                default-value="https://www.shadcn-vue.com/docs/installation"
                read-only
              />
            </div>
          </div>

          <component :is="Modal.Footer" class="pt-4">
            <component :is="Modal.Close" as-child>
              <Button variant="outline">
                Close
              </Button>
            </component>
          </component>
        </component>
      </component>`,
  }),
};
