import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { WebSocketServer } from 'ws'
import { setPersistence, setupWSConnection } from '@y/websocket-server/utils'
import * as Y from 'yjs'

const dataDir = resolve(process.env.DOCENV_DATA_DIR || '.data')
const statePath = resolve(dataDir, 'canvas.yjs')

export default defineConfig({
  plugins: [{
    name: 'local-collaboration',
    configureServer(server) {
      mkdirSync(dataDir, { recursive: true })
      setPersistence({
        bindState(_room, document) {
          try {
            Y.applyUpdate(document, readFileSync(statePath))
          } catch (error) {
            if (error.code !== 'ENOENT') throw error
          }
          document.on('update', () => {
            const pendingPath = statePath + '.tmp'
            writeFileSync(pendingPath, Y.encodeStateAsUpdate(document))
            renameSync(pendingPath, statePath)
          })
        },
        async writeState() {},
      })

      const sockets = new WebSocketServer({ noServer: true })
      server.httpServer.on('upgrade', (request, socket, head) => {
        if (request.url !== '/sync/project') return
        if (request.headers.origin !== 'http://' + request.headers.host) {
          socket.destroy()
          return
        }
        sockets.handleUpgrade(request, socket, head, peer => {
          setupWSConnection(peer, request, { docName: 'project' })
        })
      })
      server.httpServer.once('close', () => {
        for (const peer of sockets.clients) peer.terminate()
        sockets.close()
      })
    },
  }],
})
