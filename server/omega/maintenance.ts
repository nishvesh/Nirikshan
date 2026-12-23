import { z } from 'zod'
import { sha } from '../domain/maintenance.ts'
import { configuredTarget, labRuleset, resolveTarget } from '../adapters/github.ts'
import { labPorts, type LabHost } from '../adapters/lab.ts'
import { sonarIssues } from '../integrations.ts'
import { monitor } from './monitor.ts'
import { boundedGemini } from './provider.ts'
import { durationMs } from './scheduler.ts'

// Internal capabilities assembled by the one-shot CLI, never an HTTP request body.
interface ApprovedHost extends Omit<LabHost, 'stopped'> {
  project: string
  approvedBase: string
  freeTierGeminiKey: string
  runsDir: string
  signal: AbortSignal
  continuous?: boolean
}

export function maintenanceMonitor(host: ApprovedHost) {
  const target = configuredTarget()
  if (!target || target.project !== host.project || !process.env.SONAR_TOKEN ||
      process.env.MONITOR_ENABLED !== 'true' || process.env.AUTONOMOUS_WRITES_ENABLED !== 'true' || host.publisher === host.reader ||
      !sha.safeParse(host.approvedBase).success || !z.int().positive().max(16000).safeParse(host.inputReviewLimit).success) throw new Error('maintenance-preflight-blocked')
  const { database, session: id, stateDir, runsDir, signal } = host
  const stopped = () => {
    const row = database.prepare('SELECT started_at,stop_requested FROM monitoring WHERE session_id=?').get(id) as
      {started_at:string;stop_requested:number} | undefined
    return signal.aborted || !row || !!row.stop_requested || !(Date.now() < Date.parse(row.started_at) + durationMs)
  }
  const provider = boundedGemini(database, id, process.env.OMEGA_MODEL ?? '', host.freeTierGeminiKey)
  return monitor({ ...target, id, database, stateDir, runsDir, signal, provider,
    authorization: { base: host.approvedBase, ruleset: labRuleset, continuous: !!host.continuous },
    async resolve() {
      const current = await resolveTarget(host.reader)
      if (current.base !== host.approvedBase) throw new Error('unapproved-revision')
      return current
    },
    async discover({ project, branch }) {
      const scan = await sonarIssues(project, branch)
      if (!scan) throw new Error('analysis-unavailable')
      return scan.issues
    },
    maintenance: current => labPorts({ reader: host.reader, publisher: host.publisher, session: id,
      inputReviewLimit: host.inputReviewLimit, model: host.continuous ? 'gpt-6-luna' : undefined,
      stateDir, database, stopped }, current),
  })
}
