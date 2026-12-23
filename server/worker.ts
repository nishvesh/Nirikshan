import 'dotenv/config'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { db } from './db.ts'
import { configuredTarget, resolveTarget } from './adapters/github.ts'
import { getGitHub, sonarIssues } from './integrations.ts'
import { monitor } from './omega/monitor.ts'

type WorkerOptions = {
  signal: AbortSignal
  id?: string
  env: NodeJS.ProcessEnv
  database: typeof db
  github: ReturnType<typeof getGitHub>
  target: ReturnType<typeof configuredTarget>
  resolve: typeof resolveTarget
  discover: typeof sonarIssues
  createMonitor: typeof monitor
  wait: (delay: number, value?: unknown, options?: { signal?: AbortSignal }) => Promise<unknown>
  now?: () => number
}

export async function runWorker(options: WorkerOptions) {
  const { signal, env } = options
  if (!options.github || !options.target || !env.SONAR_TOKEN || env.MONITOR_ENABLED !== 'true' ||
      env.AUTONOMOUS_WRITES_ENABLED !== 'false') throw new Error('monitor-preflight-blocked')
  const worker = options.createMonitor({ database: options.database, ...options.target, signal, id: options.id ?? '',
    stateDir: env.OMEGA_STATE_DIR || '.omega', runsDir: env.RUNS_DIR || 'runs',
    resolve: () => options.resolve(options.github!),
    async discover({ project, branch }) {
      const data = await options.discover(project, branch)
      if (!data) throw new Error('sonar-unavailable')
      return data.issues
    },
  })
  const now = options.now ?? Date.now
  for (;;) {
    const { status, next } = await worker.wake()
    if (status === 'blocked') throw new Error('workflow-blocked')
    if (status === 'stopped') return
    // Wait for the actual due time, checking the local operator stop flag without polling remote services.
    while (!signal.aborted && !worker.stopping() && next > now()) {
      try { await options.wait(Math.min(5000, next - now()), undefined, { signal }) }
      catch (error) { if (!signal.aborted) throw error }
    }
    if (signal.aborted) {
      worker.pause()
      return
    }
  }
}

async function main() {
  const stop = new AbortController()
  process.once('SIGINT', () => stop.abort())
  process.once('SIGTERM', () => stop.abort())
  await runWorker({ signal: stop.signal, id: process.argv[2], env: process.env, database: db,
    github: getGitHub(), target: configuredTarget(), resolve: resolveTarget, discover: sonarIssues,
    createMonitor: monitor, wait })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main() } catch {
    console.error('Monitoring blocked. Check target, session, read credentials and local event evidence.')
    process.exitCode = 1
  } finally { db.close() }
}
