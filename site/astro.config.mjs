import { defineConfig } from "astro/config"
import react from "@astrojs/react"

// Static output. The site imports the reference engine from ../core, so Vite may read the parent directory.
// React is only used for the Sonner toast demo.
export default defineConfig({
  site: process.env.SITE_URL ?? "https://quirkling.rinyato.com",
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: { server: { fs: { allow: [".."] } } },
})
