import { fileURLToPath } from 'node:url'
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
  // Let the local site read them and follow changes to them.
  vite: {
    server: { fs: { allow: ['.', '../../documentation'] } },
    plugins: [{
      name: 'watch-guides',
      configureServer: server => { server.watcher.add(fileURLToPath(new URL('../../documentation', import.meta.url))) },
    }],
  },
})
