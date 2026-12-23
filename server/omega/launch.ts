import type Database from 'better-sqlite3'
import { Octokit } from 'octokit'
import { z } from 'zod'
import { configuredTarget, labRuleset, resolveTarget } from '../adapters/github.ts'
import { sonarIssues } from '../integrations.ts'
import { monitor } from './monitor.ts'
import { trialWindowMs } from './scheduler.ts'
import { sha } from '../domain/maintenance.ts'
import { maintenanceMonitor } from './maintenance.ts'

// Parse the complete operator command before opening any stores. No implied defaults,
// generic --yes, repository overrides, or credentials in argv.
export function authorizeOnce(args: string[], env = process.env) {
  const command = z.tuple([z.literal('--authorize-lab-draft'), z.uuid(), sha, z.literal('--confirmed-free-tier')]).safeParse(args)
  const target = configuredTarget(env)
  const reader = env.GITHUB_TOKEN?.trim()
  const publisher = env.GITHUB_PUBLISHER_TOKEN?.trim()
  if (!command.success || !target || env.MONITOR_ENABLED !== 'true' || env.AUTONOMOUS_WRITES_ENABLED !== 'true' ||
      !reader || !publisher || reader === publisher || !env.SONAR_TOKEN?.trim() || !env.GEMINI_API_KEY?.trim() ||
      env.OMEGA_MODEL !== 'gemini:gemini-3.5-flash-lite' ||
      (env.SONAR_HOST_URL || 'https://sonarcloud.io').replace(/\/$/, '') !== 'https://sonarcloud.io') {
    throw new Error('one-shot-authorization-denied')
  }
  return { session: command.data[1], approvedBase: command.data[2], project: target.project }
}

export function authorizeContinuous(args: string[], env = process.env) {
  const command = z.tuple([z.literal('--authorize-continuous-lab-draft'), z.uuid(), sha, z.literal('--confirmed-free-tier')]).safeParse(args)
  if (!command.success) throw new Error('continuous-authorization-denied')
  const onceArgs = ['--authorize-lab-draft', command.data[1], command.data[2], '--confirmed-free-tier']
  const approval = authorizeOnce(onceArgs, env)
  return { ...approval, continuous: true as const }
}

export function authorizeTrial(args: string[], env = process.env) {
  const command = z.tuple([z.literal('--authorize-lab-monitor-trial'), z.uuid(), sha, z.literal('--confirmed-read-only')]).safeParse(args)
  const target = configuredTarget(env)
  if (!command.success || !target || env.MONITOR_ENABLED !== 'true' || env.AUTONOMOUS_WRITES_ENABLED !== 'false' ||
      !env.GITHUB_TOKEN?.trim() || !env.SONAR_TOKEN?.trim() ||
      (env.SONAR_HOST_URL || 'https://sonarcloud.io').replace(/\/$/, '') !== 'https://sonarcloud.io') {
    throw new Error('trial-authorization-denied')
  }
  return { session: command.data[1], approvedBase: command.data[2], project: target.project }
}

export async function runUntilStopped(worker: {
  wake(): Promise<{status:string;next:number}>
  stopping(): boolean
  pause(): void
}, signal: AbortSignal) {
  let status = 'stopped'
  while (!signal.aborted) {
    if (worker.stopping()) {
      status = (await worker.wake()).status
      break
    }
    const outcome = await worker.wake()
    status = outcome.status
    if (status === 'stopped' || status === 'blocked') break
    let remaining = Math.max(0, outcome.next - Date.now())
    while (remaining > 0 && !signal.aborted) {
      await new Promise<void>(resolve => {
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          signal.removeEventListener('abort', onAbort)
          resolve()
        }
        const onAbort = () => finish()
        const timer = setTimeout(finish, Math.min(5000, remaining))
        signal.addEventListener('abort', onAbort, { once: true })
      })
      if (signal.aborted) {
        worker.pause()
        return 'stopped'
      }
      if (worker.stopping()) {
        status = (await worker.wake()).status
        remaining = 0
        break
      }
      if (status === 'stopped' || status === 'blocked') break
      remaining = Math.max(0, outcome.next - Date.now())
    }
    if (status === 'stopped' || status === 'blocked') break
  }
  if (signal.aborted) worker.pause()
  return signal.aborted ? 'stopped' : status
}

export async function launchTrial(database: Database.Database, args: string[], signal: AbortSignal) {
  const approval = authorizeTrial(args)
  if (signal.aborted) throw new Error('launch-cancelled')
  const reader = new Octokit({ auth: process.env.GITHUB_TOKEN!.trim(), retry: { enabled: false },
    request: { timeout: 15000, redirect: 'error' } })
  const target = await resolveTarget(reader)
  if (target.base !== approval.approvedBase) throw new Error('unapproved-revision')
  const worker = monitor({ ...target, id: approval.session, database, signal,
    stateDir: process.env.OMEGA_STATE_DIR || '.omega', runsDir: process.env.RUNS_DIR || 'runs',
    authorization: { base: approval.approvedBase, ruleset: labRuleset, trial: true }, windowMs: trialWindowMs,
    async resolve() {
      const current = await resolveTarget(reader)
      if (current.base !== approval.approvedBase) throw new Error('unapproved-revision')
      return current
    },
    async discover({ project, branch }) {
      const scan = await sonarIssues(project, branch)
      if (!scan) throw new Error('analysis-unavailable')
      return scan.issues
    },
  })
  return { session: approval.session, status: await runUntilStopped(worker, signal) }
}

export async function launchOnce(database: Database.Database, args: string[], signal: AbortSignal) {
  const approval = authorizeOnce(args)
  if (signal.aborted) throw new Error('launch-cancelled')
  const client = (token: string) => new Octokit({ auth: token.trim(), retry: { enabled: false },
    request: { timeout: 15000, redirect: 'error' } })
  const worker = maintenanceMonitor({ ...approval, database, signal,
    reader: client(process.env.GITHUB_TOKEN!), publisher: client(process.env.GITHUB_PUBLISHER_TOKEN!),
    freeTierGeminiKey: process.env.GEMINI_API_KEY!, inputReviewLimit: 16000,
    stateDir: process.env.OMEGA_STATE_DIR || '.omega', runsDir: process.env.RUNS_DIR || 'runs' })
  const { status, next } = await worker.wake()
  return { session: approval.session, status, retryAt: status === 'backoff' ? new Date(next).toISOString() : undefined }
}

export async function launchContinuous(database: Database.Database, args: string[], signal: AbortSignal) {
  const approval = authorizeContinuous(args)
  if (signal.aborted) throw new Error('launch-cancelled')
  const client = (token: string) => new Octokit({ auth: token.trim(), retry: { enabled: false },
    request: { timeout: 15000, redirect: 'error' } })
  const worker = maintenanceMonitor({ ...approval, database, signal,
    reader: client(process.env.GITHUB_TOKEN!), publisher: client(process.env.GITHUB_PUBLISHER_TOKEN!),
    freeTierGeminiKey: process.env.GEMINI_API_KEY!, inputReviewLimit: 16000,
    stateDir: process.env.OMEGA_STATE_DIR || '.omega', runsDir: process.env.RUNS_DIR || 'runs' })
  return { session: approval.session, status: await runUntilStopped(worker, signal) }
}
