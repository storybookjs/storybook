import addonDocs from '@storybook/addon-docs'
import { definePreview } from '@storybook/vue3-vite'
import { TooltipProvider } from 'reka-ui'
import { themes } from 'storybook/theming'

import { Toaster } from '@/components/ui/sonner'

import '../src/index.css'

// The stories follow the light or dark mode of the system, as the manager does: shadcn-vue's
// `dark` class for the stories, and Storybook's own dark theme for a docs page, as it loads.
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const followScheme = () => document.documentElement.classList.toggle('dark', dark.matches)
followScheme()
dark.addEventListener('change', followScheme)

export default definePreview({
  addons: [addonDocs()],
  tags: ['autodocs'],
  decorators: [
    // What shadcn-vue's docs app mounts once around every example: a tooltip provider, and the
    // toaster that a toast shows in.
    () => ({
      components: { Toaster, TooltipProvider },
      template: '<TooltipProvider><story /></TooltipProvider><Toaster position="top-center" />',
    }),
  ],
  parameters: { docs: { toc: true, theme: dark.matches ? themes.dark : themes.light } },
})
