import type Database from 'better-sqlite3'
import { Octokit } from 'octokit'
import { z } from 'zod'
import { configuredTarget } from '../adapters/github.ts'
import { sha } from '../domain/maintenance.ts'
import { maintenanceMonitor } from './maintenance.ts'

// Parse the complete operator command before opening any stores. No implied defaults,
// generic --yes, repository overrides, credentials in argv, or unattended loop.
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
