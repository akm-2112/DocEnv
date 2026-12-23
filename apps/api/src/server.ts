import { createApp } from './app.js'

const databaseUrl = process.env.DATABASE_URL
const authSecret = process.env.AUTH_SECRET
const origin = new URL(process.env.APP_ORIGIN || 'http://127.0.0.1:5173').origin

if (!databaseUrl) {
  throw new Error('Set DATABASE_URL to the DocEnv PostgreSQL database')
}

if (!authSecret || authSecret.length < 32) {
  throw new Error('Set AUTH_SECRET to a random secret of at least 32 characters')
}

const host = process.env.DOCENV_HOST || '127.0.0.1'
const app = createApp(databaseUrl, {
  origin, secret: authSecret, setupOrigin: process.env.DOCENV_HOST ? origin : undefined,
})
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => void app.close())
}

try {
  await app.listen({ host, port: 3000 })
} catch (error) {
  app.log.error(error, 'Could not start the API')
  await app.close()
  process.exitCode = 1
}
