import 'dotenv/config'
import { setTimeout as wait } from 'node:timers/promises'
import { db } from './db.ts'
import { configuredTarget, resolveTarget } from './adapters/github.ts'
import { getGitHub, sonarIssues } from './integrations.ts'
import { monitor } from './omega/monitor.ts'

const stop = new AbortController()
process.once('SIGINT', () => stop.abort())
process.once('SIGTERM', () => stop.abort())

async function main() {
  const github = getGitHub()
  const target = configuredTarget()
  if (!github || !target || !process.env.SONAR_TOKEN || process.env.MONITOR_ENABLED !== 'true' ||
      process.env.AUTONOMOUS_WRITES_ENABLED !== 'false') {
    throw new Error('monitor-preflight-blocked')
  }
  const worker = monitor({ database: db, ...target, signal: stop.signal, id: process.argv[2],
    stateDir: process.env.OMEGA_STATE_DIR || '.omega', runsDir: process.env.RUNS_DIR || 'runs',
    resolve: () => resolveTarget(github),
    async discover({ project, branch }) {
      const data = await sonarIssues(project, branch)
      if (!data) throw new Error('sonar-unavailable')
      return data.issues
    },
  })
  for (;;) {
    const { status, next } = await worker.wake()
    if (status === 'blocked') throw new Error('workflow-blocked')
    if (status === 'stopped') return
    // Wait for the actual due time, checking the local operator stop flag without polling remote services.
    while (!stop.signal.aborted && !worker.stopping() && next > Date.now()) {
      try { await wait(Math.min(5000, next - Date.now()), undefined, { signal: stop.signal }) }
      catch (error) { if (!stop.signal.aborted) throw error }
    }
    if (stop.signal.aborted) {
      worker.pause()
      return
    }
  }
}

try { await main() } catch {
  console.error('Monitoring blocked. Check target, session, read credentials and local event evidence.')
  process.exitCode = 1
} finally { db.close() }
