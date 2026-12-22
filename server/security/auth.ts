import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Express } from 'express'

const hash = (value: string) => createHash('sha256').update(value).digest()
const lifetime = 60 * 60 * 1000

export function secureApi(app: Express, env = process.env) {
  const secret = env.NIRIKSHAN_AUTH_SECRET ?? ''
  const origins = new Set((env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map(s => s.trim()).filter(s => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(s)))
  const sessions = new Map<string, number>()
  let reset = 0
  let requests = 0
  let attempts = 0
  app.disable('x-powered-by')
  app.get('/api/health', (_req, res) => res.json({ ok: true }))
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const now = Date.now()
    if (now >= reset) {
      reset = now + 60000
      requests = attempts = 0
    }
    if (++requests > 240) return res.sendStatus(429)
    const origin = req.get('Origin')
    if (origin && !origins.has(origin)) return res.sendStatus(403)
    if (!['GET', 'HEAD'].includes(req.method) && (req.get('X-Nirikshan') !== 'dashboard' || !req.is('application/json'))) {
      return res.sendStatus(403)
    }
    if (secret.length < 32) return res.status(503).json({ error: 'Operator authentication is not configured' })
    for (const [id, expiry] of sessions) if (expiry <= now) sessions.delete(id)
    next()
  })
  app.post('/api/login', (req, res) => {
    if (++attempts > 6) return res.sendStatus(429)
    const supplied = req.body?.secret
    if (typeof supplied !== 'string' || !timingSafeEqual(hash(supplied), hash(secret))) return res.sendStatus(401)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, Date.now() + lifetime)
    res.cookie('nir_session', token, { path: '/api', maxAge: lifetime, httpOnly: true, sameSite: 'strict', secure: req.secure })
    res.sendStatus(204)
  })
  app.use('/api', (req, res, next) => {
    const token = /(?:^|;\s*)nir_session=([a-f0-9]{64})(?:;|$)/.exec(req.get('Cookie') ?? '')?.[1]
    if (!token || !sessions.has(token)) return res.sendStatus(401)
    if (req.path === '/logout' && req.method === 'POST') {
      sessions.delete(token)
      res.clearCookie('nir_session', { path: '/api' })
      return res.sendStatus(204)
    }
    next()
  })
}
