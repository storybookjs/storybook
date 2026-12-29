import type { StorybookConfig } from "@storybook/react-vite";

import { join } from "pathe";

import { serveRef } from "../composition-fixtures/serve.ts";

const startRefs = async () => ({
  "storybook@8.0.0": await serveRef("8.0.0"),
  "storybook@7.6.18": await serveRef("7.6.18"),
});

// The docs tools and the manager apply the refs preset separately.
let refs: ReturnType<typeof startRefs> | undefined;

const config: StorybookConfig = {
  stories: ["../stories/**/*.stories.@(js|jsx|mjs|ts|tsx)"],
  addons: ["@storybook/addon-vitest", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  core: {
    disableWhatsNewNotifications: true,
  },
  previewHead: (head = "") => `${head}
  <style>
    body {
      border: 1px solid red;
    }
  </style>`,
  staticDirs: [{ from: "./test-static-dirs", to: "test-static-dirs" }],
  viteFinal: (config) => {
    return {
      ...config,
      optimizeDeps: {
        ...config.optimizeDeps,
        include: [...(config.optimizeDeps?.include || [])],
      },
      resolve: {
        ...config.resolve,
        alias: {
          ...config.resolve?.alias,
          "test-alias": join(import.meta.dirname, "aliased.ts"),
        },
      },
    };
  },
  // Only build-dev.ts sets localAddress. Ignore inherited refs to keep manager probes local.
  refs: (_incomingRefs, { localAddress }) => (localAddress ? (refs ??= startRefs()) : {}),
};

export default config;
