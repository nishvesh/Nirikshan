import { once } from 'node:events'
import { issue, target, head } from './fixture-crew.ts'
import { saveScan } from '../server/reports/brief.ts'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const mockedApiDependencies = vi.hoisted(() => ({ getGitHub: vi.fn(() => null), githubRepos: vi.fn(async () => []),
  omegaHealth: vi.fn(async () => ({ status: 'offline' })), sonarIssues: vi.fn(async () => null as { issues: never[] } | null), tirionAvailable: vi.fn(async () => false),
  resolveTarget: vi.fn() }))
vi.mock('../server/integrations.ts', () => ({ ...mockedApiDependencies }))
vi.mock('../server/adapters/github.ts', async importOriginal => ({ ...(await importOriginal<typeof import('../server/adapters/github.ts')>()),
  resolveTarget: mockedApiDependencies.resolveTarget }))

const appTarget = { repositoryId: 1506790053, repository: 'pavannaveen60-collab/nirikshan-maintenance-lab',
  branch: 'lab', project: 'pavannaveen60-collab_nirikshan-maintenance-lab', base: 'a'.repeat(40) }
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
  it('revokes a session cookie on logout and rejects the same cookie afterward', async () => {
    const login = await fetch(`${base}/login`, { method: 'POST', headers, body: JSON.stringify({ secret }) })
    const logoutCookie = (login.headers.get('set-cookie') ?? '').split(';')[0]
    const logout = await fetch(`${base}/logout`, { method: 'POST', headers: { cookie: logoutCookie, ...headers }, body: '{}' })
    expect(logout.status).toBe(204)
    expect(logout.headers.get('set-cookie')).toContain('Expires=Thu, 01 Jan 1970')
    expect((await fetch(`${base}/dashboard`, { headers: { cookie: logoutCookie } })).status).toBe(401)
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
    expect(await load()).toMatchObject({ evidence: { open: null, discovered: null, latestSeverities: null } })
    saveScan(db, 'report', 'a', target, [issue, { ...issue, key: 'two', severity: 'CRITICAL', component: `${target.project}:<img onerror=alert(1)>` }])
    saveScan(db, 'report', 'a', target, [])
    expect(await load()).toMatchObject({ evidence: { scans: 1, open: 2, verified: 0, latestSeverities: expect.arrayContaining(['MINOR', 'CRITICAL']) } })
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
    expect(await load()).toMatchObject({ evidence: { scans: 2, discovered: 2, open: 1, attempts: 0, latestSeverities: ['MINOR'],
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
  it('validates session requests and returns not-found responses without invoking external services', async () => {
    const request = (path: string, init?: RequestInit) => fetch(`${base}/${path}`, { ...init, headers: { cookie, ...headers, ...init?.headers } })
    expect((await request('sessions', { method: 'POST', body: JSON.stringify({ title: '', repository: 'fixture/example' }) })).status).toBe(400)
    expect((await request('missing-scout/run-scout', { method: 'POST', body: '{}' })).status).toBe(404)
    expect((await request('missing-session')).status).toBe(404)
    expect((await request('missing-session/pull-requests')).status).toBe(404)
    expect((await request('missing-session/stop', { method: 'POST', body: '{}' })).status).toBe(404)
    expect((await request('missing-report/html')).status).toBe(404)
  })
  it('returns safe 500 responses when a local integration health check throws', async () => {
    mockedApiDependencies.omegaHealth.mockRejectedValueOnce(new Error('fixture failure'))
    const response = await fetch(`${base}/integrations`, { headers: { cookie } })
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'Internal server error' })
  })
  it('creates a persisted session and completes a Scout scan using isolated GitHub and Sonar fixtures', async () => {
    for (const [key, value] of Object.entries({ MAINTENANCE_REPOSITORY: appTarget.repository,
      MAINTENANCE_REPOSITORY_ID: String(appTarget.repositoryId), MAINTENANCE_BASE_BRANCH: appTarget.branch,
      MAINTENANCE_SONAR_PROJECT_KEY: appTarget.project })) vi.stubEnv(key, value)
    mockedApiDependencies.getGitHub.mockReturnValue({} as never)
    mockedApiDependencies.resolveTarget.mockResolvedValue(appTarget)
    mockedApiDependencies.sonarIssues.mockResolvedValue({ issues: [] })
    try {
      const create = await fetch(`${base}/sessions`, { method: 'POST', headers: { cookie, ...headers },
        body: JSON.stringify({ title: 'Isolated scan', repository: appTarget.repository }) })
      expect(create.status).toBe(201)
      const session = await create.json() as { id: string }
      const tasks = await (await fetch(`${base}/sessions/${session.id}/tasks`, { headers: { cookie } })).json() as unknown[]
      expect(tasks).toHaveLength(4)
      const scan = await fetch(`${base}/sessions/${session.id}/run-scout`, { method: 'POST', headers: { cookie, ...headers }, body: '{}' })
      expect(scan.status).toBe(200)
      expect(await scan.json()).toMatchObject({ status: 'completed', issueCount: 0, source: 'sonarqube' })
      expect(mockedApiDependencies.resolveTarget).toHaveBeenCalledTimes(3)
    } finally {
      mockedApiDependencies.getGitHub.mockReturnValue(null)
      for (const key of ['MAINTENANCE_REPOSITORY', 'MAINTENANCE_REPOSITORY_ID', 'MAINTENANCE_BASE_BRANCH', 'MAINTENANCE_SONAR_PROJECT_KEY']) {
        vi.stubEnv(key, '')
      }
    }
  })
  it('rejects malformed Scout bodies and duplicate or ineligible scan starts', async () => {
    for (const [key, value] of Object.entries({ MAINTENANCE_REPOSITORY: appTarget.repository,
      MAINTENANCE_REPOSITORY_ID: String(appTarget.repositoryId), MAINTENANCE_BASE_BRANCH: appTarget.branch,
      MAINTENANCE_SONAR_PROJECT_KEY: appTarget.project })) vi.stubEnv(key, value)
    mockedApiDependencies.getGitHub.mockReturnValue({} as never)
    const { db } = await import('../server/db.ts')
    const seed = (id: string, status = 'pending', taskStatus?: string, withMonitoring = false) => {
      db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run(id, id, appTarget.repository, status, 'now', null, 'now')
      if (taskStatus) db.prepare('INSERT INTO tasks(id,session_id,agent_id,title,status,attempts,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(`${id}-scout`, id, 'scout', 'Inspect fixture', taskStatus, 0, 'now', 'now')
      if (withMonitoring) db.prepare('INSERT INTO monitoring(session_id,started_at,project) VALUES(?,?,?)').run(id, 'now', appTarget.project)
    }
    const post = (id: string, body = '{}') => fetch(`${base}/sessions/${id}/run-scout`, {
      method: 'POST', headers: { cookie, ...headers }, body,
    })
    try {
      seed('no-task')
      seed('running-task', 'pending', 'running')
      seed('already-monitoring', 'monitoring', 'pending')
      seed('monitor-row', 'pending', 'pending', true)
      expect((await post('no-task')).status).toBe(409)
      expect((await post('running-task')).status).toBe(409)
      expect((await post('already-monitoring')).status).toBe(409)
      expect((await post('monitor-row')).status).toBe(409)
      seed('bad-body', 'pending', 'pending')
      expect((await post('bad-body', '{"unexpected":true}')).status).toBe(400)
    } finally {
      mockedApiDependencies.getGitHub.mockReturnValue(null)
      for (const key of ['MAINTENANCE_REPOSITORY', 'MAINTENANCE_REPOSITORY_ID', 'MAINTENANCE_BASE_BRANCH', 'MAINTENANCE_SONAR_PROJECT_KEY']) {
        vi.stubEnv(key, '')
      }
    }
  })
  it('records unavailable Sonar and changed-base scans as safe failures', async () => {
    for (const [key, value] of Object.entries({ MAINTENANCE_REPOSITORY: appTarget.repository,
      MAINTENANCE_REPOSITORY_ID: String(appTarget.repositoryId), MAINTENANCE_BASE_BRANCH: appTarget.branch,
      MAINTENANCE_SONAR_PROJECT_KEY: appTarget.project })) vi.stubEnv(key, value)
    mockedApiDependencies.getGitHub.mockReturnValue({} as never)
    const createSession = async (id: string) => {
      const { db } = await import('../server/db.ts')
      db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run(id, id, appTarget.repository, 'pending', 'now', null, 'now')
      db.prepare('INSERT INTO tasks(id,session_id,agent_id,title,status,attempts,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(`${id}-scout`, id, 'scout', 'Inspect fixture', 'pending', 0, 'now', 'now')
    }
    try {
      await createSession('no-sonar')
      mockedApiDependencies.resolveTarget.mockResolvedValue(appTarget)
      mockedApiDependencies.sonarIssues.mockResolvedValueOnce(null)
      const noSonar = await fetch(`${base}/sessions/no-sonar/run-scout`, { method: 'POST', headers: { cookie, ...headers }, body: '{}' })
      expect(noSonar.status).toBe(502)
      expect((await noSonar.json()).error).toBe('Repository inspection failed')
      await createSession('changed-base')
      mockedApiDependencies.resolveTarget.mockReset()
      mockedApiDependencies.resolveTarget.mockResolvedValueOnce(appTarget).mockResolvedValueOnce({ ...appTarget, base: 'b'.repeat(40) })
      mockedApiDependencies.sonarIssues.mockResolvedValueOnce({ issues: [] })
      expect((await fetch(`${base}/sessions/changed-base/run-scout`, { method: 'POST', headers: { cookie, ...headers }, body: '{}' })).status).toBe(502)
    } finally {
      mockedApiDependencies.getGitHub.mockReturnValue(null)
      for (const key of ['MAINTENANCE_REPOSITORY', 'MAINTENANCE_REPOSITORY_ID', 'MAINTENANCE_BASE_BRANCH', 'MAINTENANCE_SONAR_PROJECT_KEY']) {
        vi.stubEnv(key, '')
      }
    }
  })
  it('maps malformed and oversized request bodies to client errors', async () => {
    const post = (body: string, contentType = 'application/json') => fetch(`${base}/sessions`, {
      method: 'POST', headers: { cookie, 'Content-Type': contentType, 'X-Nirikshan': 'dashboard' }, body,
    })
    expect((await post('{')).status).toBe(400)
    expect((await post('x'.repeat(17_000))).status).toBe(413)
  })
  it('checks existing sessions before refusing Scout work without a configured GitHub reader', async () => {
    const { db } = await import('../server/db.ts')
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run('no-reader', 'No reader', 'fixture/example', 'pending', 'now', null, 'now')
    const request = (path: string) => fetch(`${base}/${path}`, {
      method: 'POST', headers: { cookie, ...headers }, body: '{}',
    })
    expect((await request('sessions/no-reader/run-scout')).status).toBe(403)
    expect((await request('sessions/absent/run-scout')).status).toBe(404)
    expect((await fetch(`${base}/report/no-reader/json`, { headers: { cookie } })).status).toBe(404)
  })
  it('keeps agent status and session stop decisions grounded in persisted task and monitoring rows', async () => {
    const { db } = await import('../server/db.ts')
    const request = (path: string, init?: RequestInit) => fetch(`${base}/${path}`, { ...init, headers: { cookie, ...headers, ...init?.headers } })
    db.exec(`INSERT INTO sessions VALUES('agents','Agents','fixture/example','monitoring','now',NULL,'now');
      INSERT INTO tasks(id,session_id,agent_id,title,status,error,attempts,created_at,updated_at)
      VALUES('active-scout','agents','scout','Inspect fixture','running',NULL,1,'now','now'),
      ('failed-repair','agents','repair','Repair fixture','failed','fixture failure',1,'now','now');
      INSERT INTO monitoring(session_id,started_at,project) VALUES('agents','now','fixture/project')`)
    const agents = await (await request('agents?sessionId=agents')).json() as {id:string;status:string;currentTask:string;errors:string[]}[]
    expect(agents.find(item => item.id === 'scout')).toMatchObject({ status: 'running', currentTask: 'Inspect fixture' })
    expect(agents.find(item => item.id === 'repair')).toMatchObject({ status: 'attention', errors: ['fixture failure'] })
    expect((await request('agents?sessionId=unknown')).status).toBe(200)
    expect(await (await request('agents?sessionId=unknown')).json()).toHaveLength(4)
    expect((await request('agents')).status).toBe(200)
    expect((await request('sessions/agents/stop', { method: 'POST', body: '{}' })).status).toBe(202)
    expect(db.prepare('SELECT stop_requested FROM monitoring WHERE session_id=?').get('agents')).toMatchObject({ stop_requested: 1 })
  })
  it('serves persisted issue and recovery collections and rejects unknown report formats', async () => {
    const { db } = await import('../server/db.ts')
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run('overview-data', 'Overview data', 'fixture/example', 'pending', 'now', null, 'now')
    const request = (path: string) => fetch(`${base}/${path}`, { headers: { cookie } })
    expect(await (await request('issues')).json()).toMatchObject({ total: expect.any(Number), items: expect.any(Array) })
    expect(await (await request('recovery')).json()).toMatchObject({ sessions: expect.any(Array), timeline: expect.any(Array) })
    expect((await request('report/overview-data/json')).status).toBe(404)
    expect((await request('sessions/overview-data/pull-requests')).status).toBe(200)
  })
  it('does not count a pending task as attempted', async () => {
    const { db } = await import('../server/db.ts')
    db.exec(`INSERT INTO sessions VALUES('s','test','fixture/example','pending','now',NULL,'now');
      INSERT INTO tasks(id,session_id,agent_id,title,status,created_at,updated_at) VALUES('t','s','repair','test','pending','now','now')`)
    const report = await fetch(`${base}/report/s`, { headers: { cookie } })
    expect(await report.json()).toMatchObject({ summary: { repairsAttempted: 0 }, evidence: { scans: 0, discovered: null } })
  })
})
