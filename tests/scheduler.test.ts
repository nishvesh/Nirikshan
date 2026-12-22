import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SqliteDurableRunStore } from '@future-agi/omega-core'
import { tick, durationMs, intervalMs, TransientReadError } from '../server/omega/scheduler.ts'
import { monitor } from '../server/omega/monitor.ts'
import { brief, refreshReviews } from '../server/reports/brief.ts'
import { analysis, head, issue, target } from './fixture-crew.ts'

const dirs: string[] = []
function setup() {
  const stateDir = mkdtempSync(join(tmpdir(), 'nir-night-'))
  dirs.push(stateDir)
  const started = Date.now()
  const clock = { at: started }
  const stop = new AbortController()
  const night = { id: randomUUID(), stateDir, started, signal: stop.signal, now: () => clock.at,
    record: vi.fn(), execute: vi.fn(async (epoch: string) => `cycle-${epoch}`) }
  return { night, clock, stop }
}
afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true })
})

describe('native Omega scheduling, simulated clock only', () => {
  it('survives reopening the store and only queues due intervals inside the 390 minute window', async () => {
    const { night, clock } = setup()
    expect((await tick(night)).status).toBe('completed')
    expect((await tick(night)).status).toBe('idle')
    clock.at += intervalMs
    expect((await tick(night)).status).toBe('completed')
    expect(night.execute.mock.calls[1][0]).not.toEqual(night.execute.mock.calls[0][0])
    clock.at = night.started + durationMs
    expect((await tick(night)).status).toBe('stopped')
    expect(night.execute).toHaveBeenCalledTimes(2)
  })
  it('never schedules a second epoch under a one-shot authorization, including after a restart', async () => {
    const { night, clock } = setup()
    expect((await tick({ ...night, singleCycle: true })).status).toBe('completed')
    clock.at += intervalMs * 2
    expect((await tick({ ...night, singleCycle: true })).status).toBe('stopped')
    expect(night.execute).toHaveBeenCalledTimes(1)
  })
  it('persists exponential backoff and the epoch; stops after three retries', async () => {
    const { night, clock } = setup()
    night.execute.mockRejectedValue(new TransientReadError())
    for (const delay of [1000, 2000, 4000]) {
      const result = await tick(night)
      expect(result.next - clock.at).toBeGreaterThanOrEqual(delay)
      expect((await tick(night)).status).toBe('backoff')
      clock.at = result.next
    }
    expect((await tick(night)).status).toBe('blocked')
    expect((await tick(night)).status).toBe('blocked')
    expect(night.execute).toHaveBeenCalledTimes(4)
    expect(new Set(night.execute.mock.calls.map(([epoch]) => epoch)).size).toBe(1)
  })
  it('recovers an orphaned claim and dispatches the exact same epoch', async () => {
    const { night } = setup()
    night.record.mockImplementationOnce(() => { throw new Error('interrupted') })
    await expect(tick(night)).rejects.toThrow('interrupted')
    const store = await SqliteDurableRunStore.open(join(night.stateDir, 'queue.db'))
    const [orphan] = await store.list('running')
    store.close()
    expect((await tick(night)).status).toBe('completed')
    expect(night.execute).toHaveBeenCalledWith(orphan.input.input)
    expect(night.record).toHaveBeenCalledWith('recovered', orphan.input.input, 1)
  })
  it('does not claim more work after shutdown', async () => {
    const { night, stop } = setup()
    stop.abort()
    expect((await tick(night)).status).toBe('stopped')
    expect(night.execute).not.toHaveBeenCalled()
  })
  it('records a real tool-step cycle with offline inputs and no repair or model calls', async () => {
    vi.stubEnv('DATABASE_PATH', ':memory:')
    const { db } = await import('../server/db.ts')
    const { night } = setup()
    const options = { ...night, ...target, database: db, runsDir: join(night.stateDir, 'runs'),
      resolve: async () => target, discover: vi.fn(async () => [issue]) }
    db.prepare("INSERT INTO sessions VALUES(?, 'fixture', ?, 'pending','now',NULL,'now')").run(night.id, target.repository)
    try {
      expect((await monitor(options).wake()).status).toBe('completed')
      expect((await monitor(options).wake()).status).toBe('idle')
      expect(options.discover).toHaveBeenCalledTimes(1)
      expect(db.prepare('SELECT * FROM crew_operations').all()).toHaveLength(0)
      expect(db.prepare('SELECT cycle_id FROM scans').get()).toMatchObject({ cycle_id: expect.any(String) })
      db.prepare('UPDATE monitoring SET stop_requested=1').run()
      expect((await monitor(options).wake()).status).toBe('stopped')
      const dir = join(options.runsDir, night.id)
      expect(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))).toMatchObject({ mode: 'monitor', status: 'stopped', attempts: 0 })
      const events = readFileSync(join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
      expect(events.filter(e => e.type === 'crew.handoff')).toHaveLength(4)
      expect(events.at(-1).type).toBe('monitor.stopped')
    } finally { db.close() }
  })
  it('runs the scheduled maintenance path with offline capabilities, preserving reviews and refusing mode changes', async () => {
    vi.resetModules()
    vi.stubEnv('DATABASE_PATH', ':memory:')
    const { db } = await import('../server/db.ts')
    const { night } = setup()
    const options = { ...night, ...target, database: db, runsDir: join(night.stateDir, 'runs'),
      resolve: async () => target, discover: async () => [issue] }
    db.prepare("INSERT INTO sessions VALUES(?, 'fixture', ?, 'pending','now',NULL,'now')").run(night.id, target.repository)
    try {
      const worker = monitor({ ...options, maintenance: async () => ({
        tirion: async (item, alias) => ({ alias, task: item.task, base: target.base, head, session: 'sess_abcd', status: 'success' }),
        validate: async () => 'passed', draft: async () => ({ head, number: 1, repositoryId: target.repositoryId }),
        analysis: async () => analysis, currentHead: async () => head,
      }) })
      expect((await worker.wake()).status).toBe('completed')
      expect(() => monitor(options)).toThrow('session-mode-changed')
      expect((await worker.wake()).status).toBe('idle')
      const dir = join(options.runsDir, night.id)
      expect(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))).toMatchObject({ mode: 'maintenance', attempts: 1, verifiedAtScan: 1 })
      expect(readFileSync(join(dir, 'report.html'), 'utf8')).toContain('human review required')
      expect(readFileSync(join(dir, 'report.md'), 'utf8')).toContain('No merged fixes confirmed')
      const checks = { analysis: vi.fn(async () => analysis), currentHead: vi.fn(async () => target.base) }
      await refreshReviews(db, night.id, 'second', target, checks)
      await refreshReviews(db, night.id, 'second', target, checks)
      expect(checks.analysis).toHaveBeenCalledTimes(1)
      expect(brief(db, night.id)).toMatchObject({ blocked: 1, verified: 0, attempts: 1 })
      checks.currentHead.mockResolvedValue(head)
      await refreshReviews(db, night.id, 'third', target, checks)
      expect(brief(db, night.id)).toMatchObject({ verified: 1, blocked: 0 })
      checks.analysis.mockRejectedValue(new Error('timeout'))
      await refreshReviews(db, night.id, 'fourth', target, checks)
      expect(brief(db, night.id)).toMatchObject({ blocked: 1, verified: 0 })
    } finally { db.close() }
  })
})
