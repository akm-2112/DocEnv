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

const proxyHops = Number(process.env.DOCENV_PROXY_HOPS || 0)
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 10) {
  throw new Error('Set DOCENV_PROXY_HOPS to the number of proxies in front of the API')
}

const host = process.env.DOCENV_HOST || '127.0.0.1'
const app = createApp(databaseUrl, {
  origin, proxyHops, secret: authSecret, setupOrigin: process.env.DOCENV_HOST ? origin : undefined,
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
