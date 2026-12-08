import addonDocs from "@storybook/addon-docs"
import { definePreview } from "@storybook/react-vite"
import { Toaster as SonnerToaster } from "sonner"
import { themes } from "storybook/theming"

import "../src/index.css"
import "./shadcn-docs.css"

import { Toaster } from "../src/components/ui/toast"
import { PreviewBox } from "./preview-box"

// The stories follow the light or dark mode of the system, as the manager does; a docs page takes
// the mode the system has when it loads.
const dark = window.matchMedia("(prefers-color-scheme: dark)")
const followScheme = () =>
  document.documentElement.classList.toggle("dark", dark.matches)
followScheme()
dark.addEventListener("change", followScheme)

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
    (Story) => (
      <PreviewBox>
        <Story />
      </PreviewBox>
    ),
  ],
  parameters: {
    // The preview box is the layout.
    layout: "fullscreen",
    docs: { theme: dark.matches ? themes.dark : themes.light },
  },
})
