import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/vue3-vite';
import { TooltipProvider } from 'reka-ui';

import { Toaster } from '@/components/ui/sonner';

import '../src/index.css';

// The stories follow the light or dark mode of the system, as shadcn-vue's `dark` class does.
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const followScheme = () => document.documentElement.classList.toggle('dark', dark.matches);
followScheme();
dark.addEventListener('change', followScheme);

export default definePreview({
  addons: [addonDocs()],
  tags: ['autodocs'],
  decorators: [
    // What shadcn-vue's docs app mounts once around every example: a tooltip provider, and the
    // toaster that a toast shows in.
    () => ({
      components: { Toaster, TooltipProvider },
      template: '<TooltipProvider><story /></TooltipProvider><Toaster />',
    }),
  ],
  parameters: { docs: { toc: true } },
});
