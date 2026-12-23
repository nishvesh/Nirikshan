import type Database from 'better-sqlite3'
import { z } from 'zod'
import { summary, type CrewPorts } from '../agents/crew.ts'
import { analysisSchema, candidateSchema, decision, issueSchema, prioritize, targetSchema, type Issue, type Target } from '../domain/maintenance.ts'

const snapshot = z.object({ target: targetSchema, issues: issueSchema.array(), outcome: summary.optional(), candidate: candidateSchema.optional() })
export function saveScan(db: Database.Database, session: string, ref: string, target: Target, observations: Issue[], cycle?: string) {
  const read = (role: string) => {
    const handoff = db.prepare('SELECT payload FROM crew_handoffs WHERE run=? AND role=?').get(cycle, role) as {payload:string} | undefined
    if (!handoff) throw new Error('missing-evidence')
    return JSON.parse(handoff.payload)
  }
  const queue = prioritize(target, observations)
  const issues = queue.map(item => item.issue)
  const data = snapshot.parse({ target, issues, outcome: cycle ? read('analyst') : undefined,
    candidate: cycle ? read('repair')?.candidate : undefined })
  db.transaction(() => {
    const at = new Date().toISOString()
    const inserted = db.prepare('INSERT INTO scan_evidence(session_id,ref,at,payload) VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
      .run(session, ref, at, JSON.stringify(data))
    if (!inserted.changes) return
    const save = db.prepare(`INSERT INTO issues(id,repository,file_path,line_number,description,severity,risk,repairable,source,status,evidence,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET file_path=excluded.file_path,line_number=excluded.line_number,
      description=excluded.description,severity=excluded.severity,risk=excluded.risk,repairable=excluded.repairable,evidence=excluded.evidence`)
    for (const item of queue) {
      const { issue } = item
      save.run(item.finding, target.repository, item.file, issue.line ?? null, issue.rule ?? 'SonarQube issue',
        issue.severity?.toLowerCase() ?? 'unknown', item.risk, Number(item.eligible), 'sonarqube', 'open', JSON.stringify(issue), at)
    }
  })()
}

// Revisit previous PRs on subsequent scheduled scans. Never overwrite the original
// handoff, and never keep a green decision after lost access or a changed revision.
export async function refreshReviews(db: Database.Database, session: string, epoch: string, target: Target,
  ports: Pick<CrewPorts, 'analysis' | 'currentHead'>) {
  const rows = db.prepare(`SELECT ref,payload FROM scan_evidence s WHERE session_id=?
    AND NOT EXISTS(SELECT 1 FROM gate_reviews g WHERE g.session_id=s.session_id AND g.ref=s.ref AND g.epoch=?)`)
    .all(session, epoch) as {ref:string;payload:string}[]
  for (const row of rows) {
    const scan = snapshot.parse(JSON.parse(row.payload))
    const draft = scan.outcome?.decision.draft
    if (!draft || !scan.outcome) continue
    let analysis = null
    let status: 'blocked' | 'rejected' | 'human-review' = 'blocked'
    if (scan.target.base === target.base && scan.target.project === target.project && scan.target.branch === target.branch &&
        scan.target.repositoryId === target.repositoryId && scan.target.repository === target.repository) {
      try {
        analysis = analysisSchema.nullable().parse(await ports.analysis(draft))
        status = decision(target, draft, analysis, await ports.currentHead(draft))
      } catch { /* unavailable or closed PR: record a blocked review, never a past success */ }
    }
    const review = summary.shape.decision.parse({ status, reason: 'gate', draft, analysis })
    db.prepare('INSERT INTO gate_reviews VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
      .run(session, row.ref, epoch, new Date().toISOString(), JSON.stringify(review))
  }
}

export function sessionQueue(db: Database.Database, sessionId: string) {
  const row = db.prepare('SELECT payload FROM scan_evidence WHERE session_id=? ORDER BY rowid DESC LIMIT 1')
    .get(sessionId) as {payload:string} | undefined
  if (!row) return []
  const { target, issues } = snapshot.parse(JSON.parse(row.payload))
  return prioritize(target, issues).map(({ finding, issue, risk, file, eligible }) => ({
    id: finding, repository: target.repository, description: issue.rule ?? 'SonarQube issue', file_path: file,
    line_number: issue.line, severity: issue.severity?.toLowerCase() ?? 'unknown', risk, repairable: Number(eligible), status: 'open',
  }))
}

export function brief(db: Database.Database, sessionId: string) {
  const session = db.prepare('SELECT id,title,repository,status FROM sessions WHERE id=?').get(sessionId) as
    {id:string;title:string;repository:string;status:string} | undefined
  if (!session) return null
  const scans = db.prepare('SELECT ref,at,payload FROM scan_evidence WHERE session_id=? ORDER BY rowid').all(sessionId) as
    {ref:string;at:string;payload:string}[]
  const events = db.prepare('SELECT agent_id,type,created_at FROM events WHERE session_id=? ORDER BY id').all(sessionId) as
    {agent_id:string|null;type:string;created_at:string}[]
  const latestReview = db.prepare('SELECT at,payload FROM gate_reviews WHERE session_id=? AND ref=? ORDER BY rowid DESC LIMIT 1')
  const observations = scans.map(row => {
    const scan = snapshot.parse(JSON.parse(row.payload))
    const review = scan.outcome?.decision.draft && latestReview.get(sessionId, row.ref) as {at:string;payload:string} | undefined
    if (review && scan.outcome) scan.outcome.decision = summary.shape.decision.parse(JSON.parse(review.payload))
    return { ref: row.ref, at: row.at, reviewed: review?.at ?? row.at, ...scan }
  })
  const found = new Set<string>()
  const changes: { text: string; url?: string }[] = []
  let attempts = 0, rejected = 0, verified = 0, blocked = 0
  for (const scan of observations) {
    const { target, issues, outcome, candidate } = scan
    if (target.repository !== session.repository) throw new Error('session-target-mismatch')
    const queue = prioritize(target, issues)
    for (const item of queue) found.add(item.finding)
    if (!outcome) continue
    attempts += outcome.attempts
    const { draft, analysis, status, reason } = outcome.decision
    if (status === 'no-candidate') continue
    const item = queue.find(f => f.task === candidate?.task && f.eligible)
    const linked = item && candidate && candidate.base === target.base && candidate.alias === `nir-${item.task}` &&
      draft && candidate.head === draft.head && draft.repositoryId === target.repositoryId
    const passed = linked && status === 'human-review' && analysis && decision(target, draft, analysis, candidate.head) === 'human-review'
    if (status === 'rejected') rejected++
    if (passed) verified++
    else if (status !== 'rejected') blocked++
    const label = passed ? 'Gate passed at scan; human review required' : status === 'rejected' ? `Rejected: ${reason}` : 'Not verified'
    changes.push({ text: `${label} · ${item?.issue.key ?? 'unlinked'} · ${candidate?.session ?? 'no session'} · ${candidate?.head ?? 'no head'} · ${analysis?.analysisId ?? (analysis?.checkId ? `check ${analysis.checkId}` : 'no analysis')} · ${scan.reviewed}`,
      url: linked && target.repositoryId === 1506790053 && target.repository === 'pavannaveen60-collab/nirikshan-maintenance-lab'
        ? `https://github.com/${target.repository}/pull/${draft.number}` : undefined })
  }
  const first = observations[0]
  const last = observations.at(-1)
  const latest = last ? prioritize(last.target, last.issues) : []
  const comparable = first && last && first !== last && first.target.project === last.target.project &&
    first.target.repositoryId === last.target.repositoryId && first.target.branch === last.target.branch
  const failures = events.filter(e => e.type.endsWith('.failed')).length
  const recoveries = events.filter(e => ['monitor.recovered', 'crew.resumed'].includes(e.type)).length
  const monitorEvents = events.filter(e => e.type.startsWith('monitor.'))
  const activity = monitorEvents.length ? monitorEvents : events.filter(e => e.type.startsWith('agent.'))
  const times = activity.map(e => Date.parse(e.created_at)).filter(Number.isFinite)
  let start: number | undefined
  let activeMs = 0, measured = 0
  for (const e of activity) {
    const at = Date.parse(e.created_at)
    if (e.type.endsWith('.started')) start = at
    else if (start !== undefined && /\.(completed|failed|retry)$/.test(e.type) && at >= start) {
      activeMs += at - start
      measured++
      start = undefined
    } else if (e.type.endsWith('.recovered') || e.type.endsWith('.paused')) start = undefined
  }
  const activitySummary = measured ? `Measured work: ${(activeMs / 1000).toFixed(2)}s across ${measured} recorded attempts. Gaps are not counted as work.` : 'Active work time unavailable.'
  const incidents = events.flatMap(e => {
    const explanation: Record<string,string> = {
      'agent.failed': 'Repository or analysis unavailable. Check access and revision.',
      'monitor.failed': 'Execution blocked. Inspect the last durable handoff and operation receipt before retrying.',
      'monitor.retry': 'Transient read failure. The same epoch was queued for retry.',
      'monitor.recovered': 'An interrupted queue claim was recovered.',
      'crew.resumed': 'Omega resumed a saved checkpoint.',
      'monitor.paused': 'Worker paused; elapsed time is not proof of uninterrupted operation.',
    }
    return explanation[e.type] ? [`${e.created_at} · ${explanation[e.type]}`] : []
  })
  const elapsedSeconds = times.length > 1 ? Math.floor((Math.max(...times) - Math.min(...times)) / 1000) : null
  const attention = latest.filter(item => !item.eligible).length
  const actions: string[] = []
  if (failures) actions.push('Inspect failed scans and verify target access before retrying.')
  if (blocked) actions.push(`Recheck ${blocked} unverified candidates against the current PR heads. Do not merge.`)
  if (rejected) actions.push(`Inspect ${rejected} rejected candidates and the validation or gate failures below.`)
  if (verified) actions.push('Review candidates and recheck each current head and required gate before any human merge.')
  if (!last) actions.push('Complete a Scout scan before drawing conclusions.')
  if (attention) actions.push(`Triage ${attention} findings outside automatic repair policy.`)
  if (latest.length > attention) actions.push('Review the eligible queue. Monitoring does not perform repairs.')
  if (!actions.length) actions.push('Continue monitoring for changes.')
  return { session, scans: scans.length, discovered: last ? found.size : null, open: last?.issues.length ?? null,
    attempts, rejected, verified, blocked, failures, recoveries, elapsedSeconds, actions, changes, incidents, activitySummary,
    narrative: last ? `Completed scans: ${scans.length}. Distinct findings: ${found.size}. Open at the latest scan: ${last.issues.length}. No merged fixes confirmed.`
      : 'No completed scan is available. Issue counts and gate outcomes are unknown.',
    comparison: comparable ? `Open findings: ${first.issues.length} → ${last.issues.length} on ${last.target.branch}. ${first.at} (${first.target.base}) → ${last.at} (${last.target.base}). Observed repository revisions, not proof of resolution.` : 'Comparison unavailable: two comparable completed scans are required.',
    latestSeverities: last ? latest.map(f => f.issue.severity ?? null) : null,
    findings: latest.map(f => `${f.risk} · ${f.issue.key} · ${f.issue.rule ?? 'unknown rule'} · ${f.file}:${f.issue.line ?? '?'}`),
    timeline: events.map(e => `${e.created_at} · ${e.agent_id ?? 'system'} · ${e.type}`),
  }
}
export type Brief = NonNullable<ReturnType<typeof brief>>
