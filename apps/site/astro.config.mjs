import { defineConfig } from 'astro/config'
import react from '@astrojs/react'

export default defineConfig({
  markdown: {
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: 'light',
    },
  },
  integrations: [react()],
  devToolbar: { enabled: false },
})
