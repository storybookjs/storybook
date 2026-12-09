import addonDocs from "@storybook/addon-docs"
import { definePreview } from "@storybook/react-vite"
import { Toaster as SonnerToaster } from "sonner"

import "../src/index.css"

import { Toaster } from "../src/components/ui/toast"

export default definePreview({
  addons: [addonDocs()],
  tags: ["autodocs"],
  decorators: [
    // Stories that show a toast need the toasters an app mounts once in its root layout.
    (Story) => (
      <>
        <Story />
        <Toaster />
        <SonnerToaster position="top-center" />
      </>
    ),
  ],
  parameters: {
    docs: { toc: true },
  },
})
