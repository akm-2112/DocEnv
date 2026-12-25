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
  // The guides and their pictures live in documentation/, outside this folder.
  vite: { server: { fs: { allow: ['.', '../../documentation'] } } },
})
