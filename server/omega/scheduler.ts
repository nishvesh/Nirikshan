import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { runDueOmegaDurableTaskSchedules, SqliteDurableRunStore } from '@future-agi/omega-core'
import { agent } from '@future-agi/omega-sdk'
import { identity } from '../domain/maintenance.ts'

export const intervalMs = 10 * 60_000
export const durationMs = 390 * 60_000
export const trialWindowMs = 30 * 60_000
const scout = agent({ name: 'Scout', instructions: 'Queue the authorized monitoring workflow.', tools: [] })

export class TransientReadError extends Error {}
export interface Night {
  id: string
  started: number
  stateDir: string
  now?: () => number
  singleCycle?: boolean
  windowMs?: number
  signal: AbortSignal
  execute(epoch: string): Promise<string>
  record(kind: string, epoch: string, attempt: number, cycle?: string): void
}

// A tick is a wake-up, not a scheduling decision. Omega computes due state and epoch identity.
// Serialize queue recovery with the same single-host SQLite lock discipline as the workflow.
export async function tick(night: Night) {
  const now = night.now ?? Date.now
  const at = now()
  const window = night.windowMs ?? durationMs
  if (!Number.isSafeInteger(window) || window < 1 || window > durationMs) throw new Error('invalid-window')
  const end = night.started + window
  if (!Number.isSafeInteger(night.started) || at < night.started) throw new Error('invalid-clock')
  if (night.signal.aborted || at >= end) return { status: 'stopped', next: end }
  mkdirSync(night.stateDir, { recursive: true, mode: 0o700 })
  const lock = new Database(join(night.stateDir, 'schedule-lock.db'), { timeout: 0 })
  let store: SqliteDurableRunStore | undefined
  try {
    lock.exec('BEGIN IMMEDIATE')
    const queue = await SqliteDurableRunStore.open(join(night.stateDir, 'queue.db'))
    store = queue
    const runs = (await queue.list()).filter(run => run.sessionId === night.id)
    let work = runs.find(run => run.status === 'running' || run.status === 'queued')
    if (work?.status === 'running') {
      const orphan = work
      work = await queue.recoverStale(orphan.id, orphan.startedAt,
        { status: 'queued', reason: 'exclusive-worker-restart' }, { status: 'queued' })
      if (!work) throw new Error('lost-claim')
      night.record('recovered', String(work.input.input), Number(work.metadata?.attempt))
    }
    const latest = runs.filter(run => run.status === 'succeeded').sort((a, b) => String(b.endedAt).localeCompare(String(a.endedAt)))[0]
    if (night.singleCycle && latest) return { status: 'stopped', next: end }
    if (!work) {
      const failed = runs.find(run => run.status === 'failed')
      if (failed) return { status: 'blocked', next: end }
      await runDueOmegaDurableTaskSchedules({
        schedules: [{ scheduleId: night.id, taskId: 'scan', cadence: 'interval', intervalMs,
          epochPrefix: identity(night.id).slice(0, 16), lastRunAt: latest?.endedAt,
          lastEpochId: latest ? String(latest.input.input) : undefined }],
        now: new Date(at).toISOString(), limit: 1,
        queue: { async queueDueTask(plan, { scheduleRunKey }) {
          work = await queue.createIfAbsent({ agent: scout.spec,
            input: { input: plan.nextEpochId, sessionId: night.id },
            metadata: { scheduleRunKey, attempt: 0 } },
          records => records.some(row => row.metadata?.scheduleRunKey === scheduleRunKey))
          return !!work
        } },
      })
    }
    if (!work) return { status: 'idle', next: Math.min(end, Date.parse(latest!.endedAt!) + intervalMs) }
    const epoch = String(work.input.input)
    const retryAt = Number(work.metadata?.retryAt ?? 0)
    if (at < retryAt) return { status: 'backoff', next: Math.min(end, retryAt) }
    if (night.signal.aborted || now() >= end) return { status: 'stopped', next: end }
    const attempt = Number(work.metadata?.attempt) + 1
    if (attempt > 4) {
      await queue.update(work.id, { status: 'failed', error: 'attempt-limit' })
      night.record('failed', epoch, attempt - 1)
      return { status: 'blocked', next: end }
    }
    const metadata = { ...work.metadata, attempt }
    await queue.claim(work.id, { status: 'running', startedAt: new Date(at).toISOString(), metadata }, 'queued')
    night.record('started', epoch, attempt)
    let cycle: string
    try {
      cycle = await night.execute(epoch)
    } catch (error) {
      const retry = error instanceof TransientReadError && attempt < 4
      const next = retry ? Math.min(end, now() + 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500)) : end
      await queue.update(work.id, { status: retry ? 'queued' : 'failed',
        error: retry ? 'transient-read' : 'execution-blocked', metadata: { ...metadata, retryAt: next } })
      night.record(retry ? 'retry' : 'failed', epoch, attempt)
      return { status: retry ? 'backoff' : 'blocked', next }
    }
    const finished = now()
    // Save business evidence before the queue terminal update. Replaying the same epoch is idempotent.
    night.record('completed', epoch, attempt, cycle)
    await queue.update(work.id, { status: 'succeeded', endedAt: new Date(finished).toISOString(), metadata: { ...metadata, cycle } })
    return { status: 'completed', next: Math.min(end, finished + intervalMs) }
  } finally {
    store?.close()
    lock.close()
  }
}
