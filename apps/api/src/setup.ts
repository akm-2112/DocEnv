import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'

const setupPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>DocEnv setup</title>
  </head>
  <body>
    <main>
      <h1>DocEnv setup</h1>
      <p id="status" role="status">Checking setup link…</p>
      <noscript>Enable JavaScript to check the setup link.</noscript>
    </main>
    <script>
      const status = document.getElementById('status')
      const token = new URLSearchParams(location.hash.slice(1)).get('token')
      history.replaceState(null, '', location.pathname)

      if (!token) {
        status.textContent = 'Open the setup link from the server console.'
      } else {
        fetch('/setup/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        }).then((response) => {
          if (response.ok) status.textContent = 'Setup link is valid.'
          else if (response.status === 403) status.textContent = 'This setup link is invalid.'
          else if (response.status === 409) status.textContent = 'A workspace already exists.'
          else status.textContent = 'Couldn’t check the setup link.'
        }).catch(() => {
          status.textContent = 'Couldn’t check the setup link.'
        })
      }
    </script>
  </body>
</html>`

export function registerSetup(app: FastifyInstance, database: Pool) {
  let setupToken: Buffer | undefined

  async function workspaceExists() {
    const result = await database.query<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM workspaces)',
    )
    return result.rows[0].exists
  }

  app.addHook('onReady', async () => {
    if (!(await workspaceExists())) setupToken = randomBytes(32)
  })

  app.addHook('onListen', async () => {
    if (setupToken) {
      console.log(`DocEnv setup: ${app.listeningOrigin}/setup#token=${setupToken.toString('hex')}`)
    }
  })

  app.get('/setup', async (_request, reply) => {
    return reply
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer')
      .type('text/html')
      .send(setupPage)
  })

  app.post<{ Body: { token?: unknown } | null }>('/setup/check', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const value = request.body?.token
    if (!setupToken || typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value) ||
      !timingSafeEqual(setupToken, Buffer.from(value, 'hex'))) {
      return reply.code(403).send({ message: 'Invalid setup link' })
    }

    if (await workspaceExists()) {
      return reply.code(409).send({ message: 'A workspace already exists' })
    }

    return reply.code(204).send()
  })
}
