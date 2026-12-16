import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { transaction } from './revision-storage.js'

const namespace = 'docenv-login-v1'
const denied = { message: 'SSH login failed. Check the registered key and try again.' }

// Canonicalize the OpenSSH wire encoding and strip comments before storage.
export const publicKey = z.string().trim().max(1024)
  .regex(/^ssh-ed25519[ \t]+[A-Za-z0-9+/]{68}(?:[ \t]+[^\r\n]*)?$/)
  .transform(value => 'ssh-ed25519 ' + value.split(/\s+/)[1])
  .refine(value => Buffer.from(value.split(' ')[1], 'base64').subarray(0, 19)
    .equals(Buffer.from('0000000b7373682d6564323535313900000020', 'hex')))

export function fingerprint(key: string) {
  return 'SHA256:' + createHash('sha256').update(Buffer.from(key.split(' ')[1], 'base64')).digest('base64').replace(/=+$/, '')
}

async function verify(key: string, signature: string, message: string) {
  const dir = await mkdtemp(join(tmpdir(), 'docenv-ssh-'))
  try {
    const allowed = join(dir, 'allowed')
    const signed = join(dir, 'signature')
    await writeFile(allowed, 'docenv ' + key + '\n')
    await writeFile(signed, signature)
    return await new Promise<boolean>((resolve, reject) => {
      const child = spawn('ssh-keygen', ['-Y', 'verify', '-f', allowed, '-I', 'docenv', '-n', namespace, '-s', signed],
        { timeout: 5000, stdio: ['pipe', 'ignore', 'ignore'] })
      child.on('error', reject)
      child.on('close', code => resolve(code === 0))
      child.stdin.on('error', () => resolve(false))
      child.stdin.end(message)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const challenge = z.object({ publicKey }).strict()
const proof = z.object({ nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/), signature: z.string().min(1).max(4096) }).strict()

export function registerSSHLogin(app: FastifyInstance, database: Pool, origin: string) {
  app.post('/ssh/challenge', { bodyLimit: 2048 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const input = challenge.safeParse(request.body)
    if (!input.success) return reply.code(400).send({ message: 'An Ed25519 public key is required.' })
    const nonce = randomBytes(32).toString('base64url')
    await transaction(database, async client => {
      const { rows: [key] } = await client.query(
        'SELECT id FROM personal_access_tokens WHERE ssh_key = $1 AND revoked_at IS NULL AND expires_at > now() FOR UPDATE',
        [input.data.publicKey],
      )
      if (!key) return
      await client.query('DELETE FROM ssh_challenges WHERE expires_at <= now()')
      await client.query(
        `INSERT INTO ssh_challenges(nonce, grant_id, expires_at)
         SELECT $1, $2, now() + interval '90 seconds'
         WHERE (SELECT count(*) FROM ssh_challenges WHERE grant_id = $2) < 10`, [nonce, key.id],
      )
    })
    // Return the same response for unknown keys.
    return { nonce }
  })

  app.post('/ssh/verify', { bodyLimit: 8192 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const input = proof.safeParse(request.body)
    if (!input.success) return reply.code(400).send(denied)
    const { nonce, signature } = input.data
    // Consume before verification, even on a bad signature or concurrent replay.
    const { rows: [key] } = await database.query(
      `DELETE FROM ssh_challenges c USING personal_access_tokens t
       WHERE c.nonce = $1 AND c.expires_at > clock_timestamp() AND t.id = c.grant_id
         AND t.revoked_at IS NULL AND t.expires_at > clock_timestamp()
       RETURNING t.id, t.ssh_key`, [nonce],
    )
    if (!key) return reply.code(401).send(denied)
    const message = [namespace, origin, nonce].join('\n')
    if (!await verify(key.ssh_key, signature, message)) return reply.code(401).send(denied)
    const secret = 'docenv_pat_' + randomBytes(32).toString('base64url')
    const digest = createHash('sha256').update(secret).digest()
    await database.query('DELETE FROM ssh_sessions WHERE expires_at <= now()')
    const session = await database.query(
      `INSERT INTO ssh_sessions(digest, grant_id, expires_at)
       SELECT $1, id, least(expires_at, now() + interval '1 hour') FROM personal_access_tokens
       WHERE id = $2 AND revoked_at IS NULL AND expires_at > now()`, [digest, key.id],
    )
    if (!session.rowCount) return reply.code(401).send(denied)
    return { secret }
  })
}
