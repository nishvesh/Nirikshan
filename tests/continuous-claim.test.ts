import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ledger } from '../server/persistence/ledger.ts'
import { prioritize } from '../server/domain/maintenance.ts'
import { issue, target } from './fixture-crew.ts'

const runCycle = vi.hoisted(() => vi.fn())
vi.mock('../server/omega/workflow.ts', () => ({ runCycle }))

const dirs: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true })
})

describe('continuous repair claim recovery boundary', () => {
  it('claims one eligible task and blocks a resumed cycle when the persisted epoch/task no longer matches', async () => {
    vi.stubEnv('DATABASE_PATH', ':memory:')
    vi.resetModules()
    const { db } = await import('../server/db.ts')
    const { monitor } = await import('../server/omega/monitor.ts')
    const stateDir = mkdtempSync(join(tmpdir(), 'nir-continuous-claim-'))
    dirs.push(stateDir)
    const id = randomUUID()
    let now = Date.now()
    db.exec('CREATE TABLE gemini_calls(session TEXT, input_tokens INTEGER, output_tokens INTEGER)')
    db.prepare("INSERT INTO sessions VALUES(?, 'continuous claim fixture', ?, 'pending','now',NULL,'now')").run(id, target.repository)
    const repairs = vi.fn(async () => ({ alias: 'unused', task: 'unused', base: target.base,
      head: target.base, session: 'sess_abcd', status: 'success' as const }))
    let cycle = 0
    runCycle.mockImplementation(async options => {
      cycle += 1
      const [finding] = prioritize(options.target, [issue])
      const alias = `nir-${finding.task}`
      const repairItem = cycle === 1 ? finding : { ...finding, task: 'f'.repeat(64) }
      await options.ports.tirion(repairItem, alias, false)
      const runId = `fixture-cycle-${cycle}`
      const record = ledger(options.database, runId)
      record.deliver('scout', [issue])
      const candidate = { alias, task: finding.task, base: target.base, head: target.base, session: 'sess_abcd', status: 'success' }
      record.deliver('repair', { task: finding.task, candidate })
      const report = { findings: 1, attempts: 1, eligible: 1,
        decision: { status: 'human-review', reason: 'gate', draft: { number: 1, repositoryId: target.repositoryId, head: target.base }, analysis: null },
        unresolved: 1 }
      record.deliver('analyst', report)
      return { id: runId, report, recovery: 'fresh' }
    })
    const provider = { id: 'offline-fixture', supports: ['text'] as const, generate: vi.fn() }
    const ports = { tirion: repairs, validate: vi.fn(), draft: vi.fn(), analysis: vi.fn(), currentHead: vi.fn() }
    const worker = monitor({ database: db, ...target, id, signal: new AbortController().signal,
      stateDir, runsDir: join(stateDir, 'runs'), resolve: async () => target, discover: async () => [issue],
      now: () => now, provider, maintenance: async () => ports,
      authorization: { base: target.base, ruleset: 30220912, continuous: true } })
    try {
      expect((await worker.wake()).status).toBe('completed')
      expect(repairs).toHaveBeenCalledOnce()
      const [claim] = db.prepare('SELECT epoch,task FROM session_repair_claims WHERE session_id=?').all(id) as {epoch:string;task:string}[]
      expect(claim.task).toBe(prioritize(target, [issue])[0].task)
      now += 10 * 60_000
      const wake = await worker.wake()
      expect(wake.status).toBe('blocked')
      expect(repairs).toHaveBeenCalledOnce()
      expect(db.prepare("SELECT count(*) AS n FROM events WHERE session_id=? AND type='monitor.unresolved'").get(id)).toEqual({ n: 1 })
      expect(runCycle).toHaveBeenCalledTimes(2)
    } finally {
      db.close()
    }
  })
})
