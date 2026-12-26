import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  plugins: [react(), viteStaticCopy({
    targets: [{
      // Liberation Sans has a GPL license, and the editor never offers it.
      src: fileURLToPath(new URL('./node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url)) + '/!(Liberation)',
      dest: 'excalidraw',
      rename: { stripBase: 5 },
    }],
  })],
  // The license texts of every bundled library. public/licenses has the rest.
  build: { license: { fileName: 'licenses/libraries.txt' } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/': {
        target: 'http://127.0.0.1:3000',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
