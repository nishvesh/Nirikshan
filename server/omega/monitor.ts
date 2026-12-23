import type Database from 'better-sqlite3'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { ModelProvider } from '@future-agi/omega-core'
import type { CrewPorts } from '../agents/crew.ts'
import { identity, issueSchema, prioritize, type Issue, type Target } from '../domain/maintenance.ts'
import { ledger } from '../persistence/ledger.ts'
import { runCycle } from './workflow.ts'
import { brief, refreshReviews, saveScan } from '../reports/brief.ts'
import { saveBrief } from '../reports/render.ts'
import { tick, TransientReadError } from './scheduler.ts'
import { assertSessionRepairClaim, claimSessionRepair } from './repair-claim.ts'

interface MonitorOptions {
  database: Database.Database
  id: string
  project: string
  repository: string
  stateDir: string
  runsDir: string
  signal: AbortSignal
  resolve(): Promise<Target>
  discover(target: Target): Promise<Issue[]>
  maintenance?(target: Target): Promise<Omit<CrewPorts, 'discover'>>
  provider?: ModelProvider
  authorization?: { base: string; ruleset: number; continuous?: boolean; trial?: boolean }
  windowMs?: number
  now?: () => number
}

function denied(): never { throw new Error('monitor-is-read-only') }
async function read<T>(fetch: () => Promise<T>) {
  try { return await fetch() } catch (error) {
    const status = Number((error as { status?: unknown })?.status)
    if (status === 429 || status >= 500 || (error instanceof Error && error.name === 'TimeoutError')) {
      throw new TransientReadError('remote-service-unavailable')
    }
    throw error
  }
}

export function monitor(options: MonitorOptions) {
  const { database: db, project, repository, signal, runsDir, stateDir } = options
  const id = z.uuid().parse(options.id)
  const clock = options.now ?? Date.now
  const now = () => new Date(clock()).toISOString()
  const session = db.prepare('SELECT repository,status FROM sessions WHERE id=?').get(id) as {repository:string;status:string} | undefined
  if (!session || session.repository !== repository || !['pending', 'monitoring', 'paused'].includes(session.status)) {
    throw new Error('unauthorized-session')
  }
  db.prepare('INSERT INTO monitoring(session_id,started_at,project) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(id, now(), project)
  const start = db.prepare('SELECT started_at,project FROM monitoring WHERE session_id=?').get(id) as {started_at:string;project:string}
  if (start.project !== project) throw new Error('project-changed')
  const started = Date.parse(start.started_at)
  const dir = join(runsDir, id)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const mode = options.maintenance ? 'maintenance' : 'monitor'
  db.exec(`CREATE TABLE IF NOT EXISTS session_modes(session_id TEXT PRIMARY KEY REFERENCES sessions(id), mode TEXT NOT NULL)`)
  const authMode = options.authorization?.continuous ? 'continuous' : options.authorization?.trial ? 'trial' : 'once'
  const binding = options.authorization ? `${authMode}:${options.authorization.base}:${options.authorization.ruleset}` : mode
  db.prepare('INSERT INTO session_modes VALUES(?,?) ON CONFLICT DO NOTHING').run(id, binding)
  if (!db.prepare('SELECT 1 FROM session_modes WHERE session_id=? AND mode=?').get(id, binding)) throw new Error('session-mode-changed')
  const update = db.prepare('UPDATE sessions SET status=?,ended_at=? WHERE id=?')
  const stopping = () => !!db.prepare('SELECT 1 FROM monitoring WHERE session_id=? AND stop_requested=1').get(id)
  function record(kind: string, epoch: string, attempt: number, cycle?: string) {
    const message = `${mode === 'maintenance' ? 'Maintenance' : 'Monitoring'} ${kind}`
    const metadata = JSON.stringify({ epoch, attempt, cycle })
    db.prepare(`INSERT INTO events(session_id,agent_id,type,message,metadata,created_at)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM events WHERE session_id=? AND type=? AND metadata=?)`)
      .run(id, 'scout', `monitor.${kind}`, message, metadata, now(), id, `monitor.${kind}`, metadata)
  }
  if (options.authorization) record('authorized', binding, 0)
  function exportSession() {
    const events = db.prepare(`SELECT id,session_id,agent_id,created_at,type,metadata FROM events
      WHERE session_id=? AND (type LIKE 'monitor.%' OR type LIKE 'crew.%') ORDER BY id`).all(id)
    const report = brief(db, id)
    if (!report) throw new Error('missing-session')
    const cycles = db.prepare('SELECT epoch,base,cycle_id,completed_at FROM scans WHERE session_id=? ORDER BY rowid').all(id)
    saveBrief(runsDir, report, { mode, startedAt: start.started_at, project, cycles })
    writeFileSync(join(dir, 'events.tmp'), events.map(e => JSON.stringify(e) + '\n').join(''), { mode: 0o600, flush: true })
    renameSync(join(dir, 'events.tmp'), join(dir, 'events.jsonl'))
  }
  async function execute(epoch: string) {
    const existing = db.prepare('SELECT cycle_id FROM scans WHERE session_id=? AND epoch=?').get(id, epoch) as {cycle_id:string|null} | undefined
    if (existing?.cycle_id) return existing.cycle_id
    const target = await read(options.resolve)
    if (target.repository !== repository || target.project !== project) throw new Error('target-changed')
    db.prepare('INSERT INTO scans(session_id,epoch,base) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(id, epoch, target.base)
    const scan = db.prepare('SELECT base,cycle_id FROM scans WHERE session_id=? AND epoch=?').get(id, epoch) as {base:string;cycle_id:string|null}
    if (scan.cycle_id) return scan.cycle_id
    if (scan.base !== target.base) throw new Error('base-changed-during-scan')
    const observations = await read(() => options.discover(target))
    if ((await read(options.resolve)).base !== target.base) throw new Error('base-changed-during-scan')
    if (stopping() || signal.aborted) throw new TransientReadError('stopped')
    const ports = options.maintenance ? await options.maintenance(target) :
      { tirion: denied, validate: denied, draft: denied, analysis: denied, currentHead: denied }
    if (options.maintenance) await refreshReviews(db, id, epoch, target, ports)
    // Keep the graph choice stable on restart, including when the first run already reserved a repair.
    let provider: ModelProvider | undefined
    if (options.maintenance && options.provider) {
      db.exec(`CREATE TABLE IF NOT EXISTS cycle_dispatch(session_id TEXT, epoch TEXT, use_model INTEGER NOT NULL,
        PRIMARY KEY(session_id,epoch))`)
      const operations = ledger(db, identity('dispatch', id, epoch))
      const dispatchFinding = prioritize(target, observations).find(f => f.eligible && !operations.started(identity('tirion', f.task)))
      const needed = !!dispatchFinding
      db.prepare('INSERT INTO cycle_dispatch VALUES(?,?,?) ON CONFLICT DO NOTHING').run(id, epoch, Number(needed))
      if (dispatchFinding) claimSessionRepair(db, id, epoch, dispatchFinding.task)
      db.exec(`CREATE TABLE IF NOT EXISTS session_repair_claims(session_id TEXT PRIMARY KEY, epoch TEXT NOT NULL, task TEXT NOT NULL)`)
      const sessionClaim = db.prepare('SELECT epoch,task FROM session_repair_claims WHERE session_id=?').get(id) as {epoch:string;task:string} | undefined
      const budget = db.prepare(`SELECT count(*) AS calls, count(input_tokens) AS accounted FROM gemini_calls WHERE session=?`).get(id) as
        {calls:number;accounted:number} | undefined
      const budgetAvailable = !budget || (budget.calls === budget.accounted && budget.calls < 4)
      if (sessionClaim?.epoch === epoch && sessionClaim.task === dispatchFinding?.task && budgetAvailable &&
          db.prepare('SELECT 1 FROM cycle_dispatch WHERE session_id=? AND epoch=? AND use_model=1').get(id, epoch)) {
        provider = options.provider
      } else if (authMode === 'continuous' && sessionClaim?.epoch === epoch && dispatchFinding) {
        db.prepare('INSERT INTO events(session_id,agent_id,type,message,metadata,created_at) VALUES(?,?,?,?,?,?)')
          .run(id, 'repair', 'monitor.unresolved', 'Continuous repair recovery blocked; no model call dispatched',
            JSON.stringify({ epoch, task: sessionClaim.task, reason: 'claim-or-budget-mismatch' }), now())
        throw new Error('continuous-repair-recovery-blocked')
      }
    }
    if (authMode === 'continuous') db.exec(`CREATE TABLE IF NOT EXISTS session_repair_claims(session_id TEXT PRIMARY KEY, epoch TEXT NOT NULL, task TEXT NOT NULL)`)
    const sessionClaim = authMode === 'continuous'
      ? db.prepare('SELECT epoch,task FROM session_repair_claims WHERE session_id=?').get(id) as {epoch:string;task:string} | undefined
      : undefined
    const guardedPorts = authMode === 'continuous' ? { ...ports, async tirion(
      item: Parameters<CrewPorts['tirion']>[0], alias: string, recover: boolean) {
      const persisted = db.prepare('SELECT epoch,task FROM session_repair_claims WHERE session_id=?').get(id) as
        {epoch:string;task:string} | undefined
      assertSessionRepairClaim(persisted, epoch, item.task)
      assertSessionRepairClaim(sessionClaim, epoch, item.task)
      if (stopping() || signal.aborted) throw new Error('stopped')
      return ports.tirion(item, alias, recover)
    } } : ports
    let result: Awaited<ReturnType<typeof runCycle>>
    try {
      result = await runCycle({ database: db, stateDir, runsDir, epoch, target, provider,
        maintenance: !!options.maintenance && (!options.provider || !!provider),
        continuous: authMode === 'continuous', ports: { ...guardedPorts, discover: async () => observations } })
    } catch (error) {
      if (authMode === 'continuous' && error instanceof Error &&
          ['continuous-workflow-recovery-blocked', 'continuous-repair-claim-mismatch'].includes(error.message)) {
        db.prepare('INSERT INTO events(session_id,agent_id,type,message,metadata,created_at) VALUES(?,?,?,?,?,?)')
          .run(id, 'system', 'monitor.unresolved', 'Continuous workflow recovery blocked; prior identity and repair claim retained',
            JSON.stringify({ epoch, reason: error.message }), now())
      }
      throw error
    }
    const cycle = ledger(db, result.id)
    const queue = prioritize(target, cycle.get('scout', issueSchema.array()))
    db.transaction(() => {
      for (const event of cycle.events().filter(e => e.kind === 'handoff' || e.kind === 'resumed')) {
        const role = event.kind === 'handoff' ? event.ref : null
        const skipped = (role === 'repair' || role === 'guardian') && result.report.decision.status === 'no-candidate'
        const message = skipped ? 'No candidate processed' : role === 'guardian' ? `Guardian: ${result.report.decision.status}` : `${role ?? 'Workflow'} ${event.kind}`
        db.prepare('INSERT INTO events(session_id,agent_id,type,message,metadata,created_at) VALUES(?,?,?,?,?,?)')
          .run(id, role, `crew.${event.kind}`, message, JSON.stringify({ cycle: result.id, ref: event.ref }), event.at)
        if (role) db.prepare('UPDATE tasks SET status=?,title=?,checkpoint=?,updated_at=?,attempts=attempts+?,error=NULL WHERE session_id=? AND agent_id=?')
          .run(skipped ? 'skipped' : 'completed', message, result.id, event.at, role === 'repair' ? result.report.attempts : Number(!skipped), id, role)
      }
      saveScan(db, id, result.id, target, queue.map(item => item.issue), result.id)
      db.prepare('UPDATE scans SET cycle_id=?,completed_at=? WHERE session_id=? AND epoch=?').run(result.id, now(), id, epoch)
    }).immediate()
    return result.id
  }
  function finish() {
    update.run('stopped', now(), id)
    record('stopped', 'operator', 0)
    exportSession()
    return { status: 'stopped', next: Date.now() }
  }
  return { stopping, async wake() {
    if (stopping()) return finish()
    update.run('monitoring', null, id)
    const result = await tick({ id, started, signal, stateDir, execute, record, windowMs: options.windowMs, now: options.now,
      singleCycle: !!options.authorization && authMode === 'once' })
    if (options.authorization && result.status === 'backoff') update.run('paused', null, id)
    if (stopping()) return finish()
    if (signal.aborted && result.status !== 'blocked') {
      pause()
      return { status: 'stopped', next: Date.now() }
    } else {
      if (options.authorization && authMode === 'once' && result.status === 'completed') {
        update.run('stopped', now(), id)
        record('stopped', 'single-cycle', 0)
      } else if (result.status === 'stopped' || result.status === 'blocked') {
        update.run(result.status, now(), id)
        if (result.status === 'stopped') record('stopped', 'deadline', 0)
      }
      exportSession()
    }
    return result
  }, pause }
  function pause() {
    update.run('paused', null, id)
    record('paused', now(), 0)
    exportSession()
  }
}
