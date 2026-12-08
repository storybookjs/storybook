import { defineMain } from "@storybook/react-vite/node"

export default defineMain({
  stories: ["../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs"],
  framework: "@storybook/react-vite",
  core: { disableTelemetry: true },
  // Images that stories refer to by absolute path.
  staticDirs: ["../public"],
})
