import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { db } from './db'
import { githubRepos, omegaHealth, sonarIssues, tirionAvailable } from './integrations'

const app = express()
app.use(cors())
app.use(express.json({ limit: '1mb' }))

const agentIds = ['scout', 'repair', 'guardian', 'analyst'] as const

function now() { return new Date().toISOString() }
function row<T = any>(sql: string, params: any[] = []) {
  return db.prepare(sql).all(...params) as T[]
}
function event(sessionId: string | null, agentId: string | null, type: string, message: string, metadata?: object) {
  db.prepare('INSERT INTO events(session_id,agent_id,type,message,metadata,created_at) VALUES(?,?,?,?,?,?)')
    .run(sessionId, agentId, type, message, metadata ? JSON.stringify(metadata) : null, now())
}

app.get('/api/health', async (_req, res) => {
  const [omega, tirion] = await Promise.all([omegaHealth(), tirionAvailable()])
  res.json({ ok: true, omega, tirion, timestamp: now() })
})

app.get('/api/dashboard', async (_req, res) => {
  const sessions = row<any>('SELECT * FROM sessions ORDER BY created_at DESC LIMIT 20')
  const issues = row<any>('SELECT * FROM issues ORDER BY created_at DESC LIMIT 100')
  const pullRequests = row<any>('SELECT * FROM pull_requests ORDER BY created_at DESC LIMIT 20')
  res.json({
    repositories: await githubRepos(),
    sessions,
    issues,
    pullRequests,
    pendingApprovals: row('SELECT * FROM tasks WHERE status = ?', ['awaiting_approval']).length,
  })
})

app.get('/api/agents', (_req, res) => {
  const names: Record<string, string> = {
    scout: 'Scout Agent',
    repair: 'Repair Engineer',
    guardian: 'Quality Guardian',
    analyst: 'Morning Analyst',
  }
  res.json(agentIds.map((id) => {
    const task = db.prepare('SELECT * FROM tasks WHERE agent_id=? ORDER BY updated_at DESC LIMIT 1').get(id) as any
    const events = row<any>('SELECT * FROM events WHERE agent_id=? ORDER BY created_at DESC LIMIT 8', [id])
    return {
      id,
      name: names[id],
      status: task?.status === 'running' ? 'running' : task?.status === 'failed' ? 'attention' : 'idle',
      currentTask: task?.title || 'Waiting for repository task',
      duration: task ? 'In session' : '0m',
      lastActivity: events[0]?.created_at || null,
      recentLogs: events.map((item) => item.message),
      errors: task?.error ? [task.error] : [],
      completedTasks: row('SELECT * FROM tasks WHERE agent_id=? AND status=?', [id, 'completed']).length,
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

app.post('/api/sessions', (req, res) => {
  const parsed = sessionSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Invalid session request', details: parsed.error.flatten() })
  const id = randomUUID()
  db.prepare('INSERT INTO sessions(id,title,repository,status,started_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, parsed.data.title, parsed.data.repository, 'running', now(), now())
  for (const agentId of agentIds) {
    const taskId = randomUUID()
    db.prepare('INSERT INTO tasks(id,session_id,agent_id,title,status,attempts,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(taskId, id, agentId, agentId === 'scout' ? 'Discover repository findings' : 'Awaiting Scout handoff', 'pending', 0, now(), now())
  }
  event(id, 'scout', 'session.started', 'Maintenance session created', { repository: parsed.data.repository })
  res.status(201).json({ id, title: parsed.data.title, repository: parsed.data.repository, status: 'running' })
})

app.delete('/api/sessions/:id', (req, res) => {
  const deleteSession = db.transaction((sessionId: string) => {
    const session = db.prepare('SELECT id FROM sessions WHERE id=?').get(sessionId)
    if (!session) return 'missing'
    const activeTask = db.prepare("SELECT id FROM tasks WHERE session_id=? AND status='running' LIMIT 1").get(sessionId)
    if (activeTask) return 'active'

    db.prepare('DELETE FROM tasks WHERE session_id=?').run(sessionId)
    db.prepare('DELETE FROM events WHERE session_id=?').run(sessionId)
    db.prepare('DELETE FROM pull_requests WHERE session_id=?').run(sessionId)
    db.prepare('DELETE FROM sessions WHERE id=?').run(sessionId)
    return 'deleted'
  })
  const result = deleteSession(req.params.id)
  if (result === 'missing') return res.status(404).json({ error: 'Session not found' })
  if (result === 'active') return res.status(409).json({ error: 'Cannot delete a session while one of its tasks is running.' })
  res.status(204).end()
})

app.get('/api/sessions/:id/events', (req, res) => {
  res.json(row('SELECT * FROM events WHERE session_id=? ORDER BY created_at ASC', [req.params.id]))
})

app.post('/api/sessions/:id/run-scout', async (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(req.params.id) as any
  if (!session) return res.status(404).json({ error: 'Session not found' })
  const task = db.prepare("SELECT * FROM tasks WHERE session_id=? AND agent_id='scout'").get(req.params.id) as any
  db.prepare('UPDATE tasks SET status=?,checkpoint=?,attempts=attempts+1,updated_at=? WHERE id=?')
    .run('running', 'repository-inspection', now(), task.id)
  event(session.id, 'scout', 'agent.started', 'Scout began repository inspection')
  try {
    const projectKey = typeof req.body.projectKey === 'string' ? req.body.projectKey : ''
    const sonar = await sonarIssues(projectKey)
    if (sonar?.issues) {
      const insert = db.prepare(`INSERT OR IGNORE INTO issues(id,repository,file_path,line_number,description,severity,risk,repairable,source,status,evidence,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      for (const issue of sonar.issues) {
        insert.run(issue.key, session.repository, issue.component?.split(':').pop() || null,
          issue.line || null, issue.message || 'SonarQube issue', (issue.severity || 'MAJOR').toLowerCase(),
          'bounded', 1, 'sonarqube', 'open', JSON.stringify(issue), now())
      }
    }
    db.prepare('UPDATE tasks SET status=?,checkpoint=?,output=?,updated_at=? WHERE id=?')
      .run('completed', 'issues-mapped', JSON.stringify({ source: projectKey ? 'sonarqube' : 'repository-only', issueCount: sonar?.issues?.length || 0 }), now(), task.id)
    event(session.id, 'scout', 'agent.completed', 'Scout completed repository inspection', { sonarConfigured: Boolean(sonar) })
    res.json({ status: 'completed', issueCount: sonar?.issues?.length || 0, source: projectKey ? 'sonarqube' : 'repository-only' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Scout failure'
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

app.get('/api/report/:sessionId', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id=?').get(req.params.sessionId) as any
  if (!session) return res.status(404).json({ error: 'Session not found' })
  const tasks = row('SELECT * FROM tasks WHERE session_id=?', [req.params.sessionId])
  const events = row('SELECT * FROM events WHERE session_id=? ORDER BY created_at ASC', [req.params.sessionId])
  res.json({
    session,
    tasks,
    events,
    summary: {
      tasksCompleted: tasks.filter((item: any) => item.status === 'completed').length,
      repairsAttempted: tasks.filter((item: any) => item.agent_id === 'repair').length,
      repairsSuccessful: tasks.filter((item: any) => item.agent_id === 'repair' && item.status === 'completed').length,
      failures: tasks.filter((item: any) => item.status === 'failed').length,
      recoveryEvents: events.filter((item: any) => item.type.includes('recover')).length,
    },
  })
})

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error)
  res.status(500).json({ error: 'Internal server error' })
})

const port = Number(process.env.PORT || 3001)
app.listen(port, () => console.log(`Nirikshan API listening on http://127.0.0.1:${port}`))
