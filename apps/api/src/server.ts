import { createApp } from './app.js'

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  throw new Error('Set DATABASE_URL to the DocEnv PostgreSQL database')
}

const app = createApp(databaseUrl)

try {
  await app.listen({ host: '127.0.0.1', port: 3000 })
} catch (error) {
  app.log.error(error, 'Could not start the API')
  await app.close()
  process.exitCode = 1
}
