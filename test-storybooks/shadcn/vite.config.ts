import { resolve } from "node:path"

import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
      "next/link": resolve(import.meta.dirname, "./src/shims/next-link.tsx"),
      "next/image": resolve(import.meta.dirname, "./src/shims/next-image.tsx"),
      "next/font/google": resolve(import.meta.dirname, "./src/shims/next-font-google.ts"),
    },
  },
})
