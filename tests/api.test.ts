import { once } from 'node:events'
import { issue, target, head } from './fixture-crew.ts'
import { saveScan } from '../server/reports/brief.ts'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const secret = 'local-test-only-'.repeat(3)
const headers = { 'Content-Type': 'application/json', 'X-Nirikshan': 'dashboard' }
let server: Server
let base: string
let cookie: string

beforeAll(async () => {
  vi.stubEnv('NIRIKSHAN_AUTH_SECRET', secret)
  vi.stubEnv('DATABASE_PATH', ':memory:')
  vi.stubEnv('GITHUB_TOKEN', '')
  vi.stubEnv('MAINTENANCE_REPOSITORY', '')
  const { default: app } = await import('../server/app.ts')
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('missing test port')
  base = `http://127.0.0.1:${address.port}/api`
  const login = await fetch(`${base}/login`, { method: 'POST', headers, body: JSON.stringify({ secret }) })
  expect(login.status).toBe(204)
  const credentials = login.headers.get('set-cookie') ?? ''
  expect(credentials).toContain('HttpOnly')
  expect(credentials).toContain('SameSite=Strict')
  cookie = credentials.split(';')[0]
})

afterAll(async () => {
  server?.close()
  const { db } = await import('../server/db.ts')
  db.close()
  vi.unstubAllEnvs()
})

describe('operator API', () => {
  it('keeps health public but protects records and integration details', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true })
    for (const path of ['dashboard', 'agents', 'issues', 'report/123', 'recovery', 'integrations']) {
      expect((await fetch(`${base}/${path}`)).status).toBe(401)
    }
    expect((await fetch(`${base}/dashboard`, { headers: { cookie } })).status).toBe(200)
  })
  it('refuses untrusted origins even with an authentic cookie', async () => {
    const response = await fetch(`${base}/dashboard`, { headers: { cookie, origin: 'https://untrusted.invalid' } })
    expect(response.status).toBe(403)
    expect(response.headers.has('access-control-allow-origin')).toBe(false)
  })
  it('rejects an invalid operator secret', async () => {
    const response = await fetch(`${base}/login`, { method: 'POST', headers, body: JSON.stringify({ secret: 'bad' }) })
    expect(response.status).toBe(401)
    expect(response.headers.has('set-cookie')).toBe(false)
  })
  it('requires a non-simple request and checks target authorization server-side', async () => {
    const body = JSON.stringify({ title: 'unapproved', repository: 'nishvesh/Nirikshan' })
    for (const requestHeaders of [{ cookie, 'Content-Type': 'application/json' }, { cookie, ...headers }]) {
      expect((await fetch(`${base}/sessions`, { method: 'POST', headers: requestHeaders, body })).status).toBe(403)
    }
  })
  it('renders only session evidence and escapes imported content in both exports', async () => {
    const { db } = await import('../server/db.ts')
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run('report', '<script>bad()</script>', target.repository, 'pending', 'now', null, 'now')
    const path = `${base}/report/report`
    const load = async () => (await fetch(path, { headers: { cookie } })).json()
    expect(await load()).toMatchObject({ evidence: { open: null, discovered: null } })
    saveScan(db, 'report', 'a', target, [issue, { ...issue, key: 'two', component: `${target.project}:<img onerror=alert(1)>` }])
    saveScan(db, 'report', 'a', target, [])
    expect(await load()).toMatchObject({ evidence: { scans: 1, open: 2, verified: 0 } })
    for (const format of ['html', 'markdown']) {
      expect((await fetch(`${path}/${format}`)).status).toBe(401)
      const file = await fetch(`${path}/${format}`, { headers: { cookie } })
      expect(file.headers.get('content-disposition')).toContain('attachment')
      const text = await file.text()
      expect(text).toContain('Comparison unavailable')
      expect(text).not.toMatch(/<script|<img/)
      expect(text).toContain('&lt;img')
    }
    saveScan(db, 'report', 'b', { ...target, base: head }, [issue])
    expect(await load()).toMatchObject({ evidence: { scans: 2, discovered: 2, open: 1, attempts: 0,
      comparison: expect.stringContaining('2 → 1'), narrative: expect.stringContaining('No merged fixes confirmed') } })
  })
  it('shows the latest session queue, not stale findings from previous scans or other sessions', async () => {
    const { db } = await import('../server/db.ts')
    const request = (path: string) => fetch(`${base}/${path}`, { headers: { cookie } })
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run('scoped', 'Scoped', target.repository, 'pending', 'now', null, 'now')
    saveScan(db, 'scoped', 'a', target, [issue])
    const dashboard = async () => await (await request('dashboard?sessionId=scoped')).json() as {issues: unknown[]; readiness: unknown}
    const first = await dashboard()
    expect(first.issues).toHaveLength(1)
    expect(first.issues[0]).toMatchObject({ repairable: 1, risk: 'low' })
    expect(first.readiness).toMatchObject({ writesEnabled: false, liveChecksPerformed: false })
    expect(JSON.stringify(first.readiness)).not.toContain(secret)
    saveScan(db, 'scoped', 'b', target, [])
    expect((await dashboard()).issues).toEqual([])
    expect(await (await request('sessions/scoped')).json()).toMatchObject({ id: 'scoped' })
    for (const suffix of ['tasks', 'pull-requests', 'events?after=0']) {
      expect(await (await request(`sessions/scoped/${suffix}`)).json()).toEqual([])
      expect((await fetch(`${base}/sessions/scoped/${suffix}`)).status).toBe(401)
    }
    expect((await request('sessions/scoped/events?after=-1')).status).toBe(400)
  })
  it('does not count a pending task as attempted', async () => {
    const { db } = await import('../server/db.ts')
    db.exec(`INSERT INTO sessions VALUES('s','test','fixture/example','pending','now',NULL,'now');
      INSERT INTO tasks(id,session_id,agent_id,title,status,created_at,updated_at) VALUES('t','s','repair','test','pending','now','now')`)
    const report = await fetch(`${base}/report/s`, { headers: { cookie } })
    expect(await report.json()).toMatchObject({ summary: { repairsAttempted: 0 }, evidence: { scans: 0, discovered: null } })
  })
})
