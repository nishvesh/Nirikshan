import 'dotenv/config'
import express from 'express'
import { secureApi } from './security/auth.ts'
import { brief, saveScan, sessionQueue } from './reports/brief.ts'
import { readiness } from './readiness.ts'
import { html, markdown } from './reports/render.ts'
import { configuredTarget, resolveTarget } from './adapters/github.ts'
import { prioritize } from './domain/maintenance.ts'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { db } from './db'
import { getGitHub, githubRepos, omegaHealth, sonarIssues, tirionAvailable } from './integrations'

const app = express()
app.use(express.json({ limit: '16kb' }))
secureApi(app)

const agentIds = ['scout', 'repair', 'guardian', 'analyst'] as const

function now() { return new Date().toISOString() }
function row<T = any>(sql: string, params: any[] = []) {
  return db.prepare(sql).all(...params) as T[]
}
function event(sessionId: string | null, agentId: string | null, type: string, message: string, metadata?: object) {
  db.prepare('INSERT INTO events(session_id,agent_id,type,message,metadata,created_at) VALUES(?,?,?,?,?,?)')
    .run(sessionId, agentId, type, message, metadata ? JSON.stringify(metadata) : null, now())
}

app.get('/api/integrations', async (_req, res) => {
  const [omega, tirion] = await Promise.all([omegaHealth(), tirionAvailable()])
  res.json({ ok: true, omega, tirion, timestamp: now() })
})

app.get('/api/dashboard', async (req, res) => {
  const sessions = row<any>('SELECT * FROM sessions ORDER BY created_at DESC LIMIT 20')
  const current = sessions.find(s => s.id === req.query.sessionId) ?? sessions[0]
  const scoped = req.query.sessionId !== undefined
  const issues = scoped ? (current ? sessionQueue(db, current.id) : []) : row('SELECT * FROM issues ORDER BY created_at DESC LIMIT 100')
  const pullRequests = scoped ? (current ? brief(db, current.id)?.changes.filter(c => c.url) : []) :
    row('SELECT * FROM pull_requests ORDER BY created_at DESC LIMIT 20')
  res.json({
    readiness: readiness(),
    repositories: (configuredTarget() ? await githubRepos() : []).filter(repo => {
      const target = configuredTarget()
      return repo.id === target?.repositoryId && repo.fullName === target.repository
    }),
    sessions,
    issues,
    pullRequests,
    pendingApprovals: current ? row('SELECT id FROM tasks WHERE session_id=? AND status=?', [current.id, 'awaiting_approval']).length : 0,
  })
})

app.get('/api/agents', (req, res) => {
  const session = typeof req.query.sessionId === 'string' && req.query.sessionId ? req.query.sessionId :
    row('SELECT id FROM sessions ORDER BY created_at DESC LIMIT 1')[0]?.id ?? null
  const names: Record<string, string> = {
    scout: 'Scout Agent',
    repair: 'Repair Engineer',
    guardian: 'Quality Guardian',
    analyst: 'Morning Analyst',
  }
  res.json(agentIds.map((id) => {
    const task = db.prepare('SELECT * FROM tasks WHERE agent_id=? AND session_id=? ORDER BY updated_at DESC LIMIT 1').get(id, session) as any
    const events = row<any>('SELECT * FROM events WHERE agent_id=? AND session_id=? ORDER BY id DESC LIMIT 8', [id, session])
    const start = events.find(e => e.type === 'agent.started' || e.type === 'monitor.started')
    const end = events.find(e => ['agent.completed', 'agent.failed', 'crew.handoff', 'monitor.failed'].includes(e.type))
    const elapsed = start && end ? Date.parse(end.created_at) - Date.parse(start.created_at) : Number.NaN
    return {
      id,
      name: names[id],
      status: task?.status === 'running' ? 'running' : task?.status === 'failed' ? 'attention' : 'idle',
      currentTask: task?.title || 'Waiting for repository task',
      duration: elapsed >= 0 ? `${(elapsed / 1000).toFixed(2)}s to handoff` : 'Not measured',
      lastActivity: events[0]?.created_at || null,
      recentLogs: events.map((item) => item.message),
      errors: task?.error ? [task.error] : [],
      completedTasks: row('SELECT id FROM tasks WHERE agent_id=? AND session_id=? AND status=?', [id, session, 'completed']).length,
    }
  }))
})

app.get('/api/issues', (_req, res) => {
  res.json({ items: row('SELECT * FROM issues ORDER BY created_at DESC'), total: row('SELECT COUNT(*) AS count FROM issues')[0].count })
})

const sessionSchema = z.object({
  title: z.string().min(1).max(160),
  repository: z.string().min(1).max(300),
})

app.post('/api/sessions', async (req, res) => {
  const parsed = sessionSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Invalid session request', details: parsed.error.flatten() })
  const github = getGitHub()
  if (!github || configuredTarget()?.repository !== parsed.data.repository) return res.sendStatus(403)
  await resolveTarget(github)
  const id = randomUUID()
  db.prepare('INSERT INTO sessions(id,title,repository,status,started_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, parsed.data.title, parsed.data.repository, 'pending', now(), now())
  for (const agentId of agentIds) {
    const taskId = randomUUID()
    db.prepare('INSERT INTO tasks(id,session_id,agent_id,title,status,attempts,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(taskId, id, agentId, agentId === 'scout' ? 'Discover repository findings' : 'Awaiting Scout handoff', 'pending', 0, now(), now())
  }
  event(id, 'scout', 'session.started', 'Maintenance session created', { repository: parsed.data.repository })
  res.status(201).json({ id, title: parsed.data.title, repository: parsed.data.repository, status: 'pending' })
})

app.get('/api/sessions/:id', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(req.params.id)
  if (!session) return res.sendStatus(404)
  res.json(session)
})

app.get('/api/sessions/:id/tasks', (req, res) => {
  res.json(row('SELECT * FROM tasks WHERE session_id=? ORDER BY created_at,id', [req.params.id]))
})

app.get('/api/sessions/:id/pull-requests', (req, res) => {
  const data = brief(db, req.params.id)
  if (!data) return res.sendStatus(404)
  res.json(data.changes.filter(change => change.url))
})

app.get('/api/sessions/:id/events', (req, res) => {
  const after = z.string().regex(/^\d{1,15}$/).safeParse(req.query.after ?? '0')
  if (!after.success) return res.sendStatus(400)
  res.json(row('SELECT * FROM events WHERE session_id=? AND id>? ORDER BY id', [req.params.id, Number(after.data)]))
})

app.post('/api/sessions/:id/run-scout', async (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(req.params.id) as any
  if (!session) return res.status(404).json({ error: 'Session not found' })
  const github = getGitHub()
  if (!github || !configuredTarget() || session.repository !== configuredTarget()?.repository) return res.sendStatus(403)
  if (!z.strictObject({}).safeParse(req.body).success) return res.sendStatus(400)
  const task = db.prepare("SELECT * FROM tasks WHERE session_id=? AND agent_id='scout'").get(req.params.id) as any
  if (!task || task.status === 'running' || session.status !== 'pending' ||
      db.prepare('SELECT 1 FROM monitoring WHERE session_id=?').get(session.id)) return res.sendStatus(409)
  db.prepare('UPDATE tasks SET status=?,checkpoint=?,attempts=attempts+1,updated_at=? WHERE id=?')
    .run('running', 'repository-inspection', now(), task.id)
  event(session.id, 'scout', 'agent.started', 'Scout began repository inspection')
  try {
    const target = await resolveTarget(github)
    const sonar = await sonarIssues(target.project, target.branch)
    if (!sonar) throw new Error('analysis-unavailable')
    const queue = prioritize(target, sonar.issues)
    if ((await resolveTarget(github)).base !== target.base) throw new Error('base-changed-during-scan')
    const result = { status: 'completed', issueCount: queue.length, source: 'sonarqube' }
    db.transaction(() => {
      db.prepare('UPDATE tasks SET status=?,checkpoint=?,output=?,error=NULL,updated_at=? WHERE id=?')
        .run('completed', 'issues-mapped', JSON.stringify(result), now(), task.id)
      saveScan(db, session.id, randomUUID(), target, sonar.issues)
      event(session.id, 'scout', 'agent.completed', 'Scout completed repository inspection', result)
    })()
    res.json(result)
  } catch {
    const message = 'GitHub or SonarQube analysis unavailable'
    db.prepare('UPDATE tasks SET status=?,error=?,updated_at=? WHERE id=?').run('failed', message, now(), task.id)
    event(session.id, 'scout', 'agent.failed', message)
    res.status(502).json({ error: 'Repository inspection failed', detail: message })
  }
})

app.get('/api/recovery', (_req, res) => {
  const sessions = row<any>('SELECT * FROM sessions ORDER BY created_at DESC')
  const timeline = row<any>('SELECT * FROM events ORDER BY created_at DESC LIMIT 100')
  res.json({ sessions, timeline })
})

app.post('/api/sessions/:id/stop', (req, res) => {
  const updated = db.prepare('UPDATE monitoring SET stop_requested=1 WHERE session_id=?').run(req.params.id)
  if (!updated.changes) return res.sendStatus(404)
  res.status(202).json({ status: 'stop-requested' })
})

app.get('/api/report/:sessionId/:format', (req, res) => {
  const data = brief(db, req.params.sessionId)
  if (!data) return res.sendStatus(404)
  res.set('X-Content-Type-Options', 'nosniff')
  if (req.params.format === 'markdown') return res.attachment('report.md').type('text/markdown').send(markdown(data))
  if (req.params.format === 'html') return res.attachment('report.html').type('text/html').send(html(data))
  res.sendStatus(404)
})

app.get('/api/report/:sessionId', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(req.params.sessionId) as any
  if (!session) return res.status(404).json({ error: 'Session not found' })
  const tasks = row('SELECT * FROM tasks WHERE session_id=?', [req.params.sessionId])
  const events = row('SELECT * FROM events WHERE session_id=? ORDER BY created_at ASC', [req.params.sessionId])
  const evidence = brief(db, req.params.sessionId)
  res.json({
    session,
    evidence,
    tasks,
    events,
    summary: {
      tasksCompleted: tasks.filter((item: any) => item.status === 'completed').length,
      repairsAttempted: evidence?.attempts ?? 0,
      repairsSuccessful: evidence?.verified ?? 0,
      failures: evidence?.failures ?? 0,
      recoveryEvents: evidence?.recoveries ?? 0,
    },
  })
})

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof SyntaxError) return res.sendStatus(400)
  if (error && typeof error === 'object' && 'status' in error && error.status === 413) return res.sendStatus(413)
  res.status(500).json({ error: 'Internal server error' })
})

export default app
