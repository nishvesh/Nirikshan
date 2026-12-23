import { afterEach, describe, expect, it, vi } from 'vitest'

const monitor = vi.hoisted(() => vi.fn<(options: Record<string, unknown>) => Record<string, unknown>>(() => ({})))
const resolveTarget = vi.hoisted(() => vi.fn<(reader: unknown) => Promise<unknown>>())
const sonarIssues = vi.hoisted(() => vi.fn(async () => null as { issues: never[] } | null))
const labPorts = vi.hoisted(() => vi.fn<(host: Record<string, unknown>, target: unknown) => Promise<Record<string, unknown>>>(
  async () => ({ tirion: vi.fn(), validate: vi.fn(), draft: vi.fn(), analysis: vi.fn(), currentHead: vi.fn() })))
const boundedGemini = vi.hoisted(() => vi.fn(() => ({ id: 'fixture-provider' })))
vi.mock('../server/omega/monitor.ts', () => ({ monitor }))
vi.mock('../server/adapters/lab.ts', () => ({ labPorts }))
vi.mock('../server/omega/provider.ts', () => ({ boundedGemini }))
vi.mock('../server/adapters/github.ts', async importOriginal => ({ ...(await importOriginal<typeof import('../server/adapters/github.ts')>()), resolveTarget }))
vi.mock('../server/integrations.ts', async importOriginal => ({ ...(await importOriginal<typeof import('../server/integrations.ts')>()), sonarIssues }))

import { maintenanceMonitor } from '../server/omega/maintenance.ts'

const target = { repositoryId: 1506790053, repository: 'pavannaveen60-collab/nirikshan-maintenance-lab',
  branch: 'lab', project: 'pavannaveen60-collab_nirikshan-maintenance-lab', base: 'a'.repeat(40) }
type FixtureTarget = typeof target
const env = { MAINTENANCE_REPOSITORY: target.repository, MAINTENANCE_REPOSITORY_ID: String(target.repositoryId),
  MAINTENANCE_BASE_BRANCH: target.branch, MAINTENANCE_SONAR_PROJECT_KEY: target.project,
  SONAR_TOKEN: 'fixture-sonar', MONITOR_ENABLED: 'true', AUTONOMOUS_WRITES_ENABLED: 'true',
  OMEGA_MODEL: 'gemini:gemini-3.5-flash-lite' }
const signal = new AbortController().signal

function host(continuous = false) {
  const get = vi.fn().mockReturnValue({ started_at: new Date().toISOString(), stop_requested: 0 })
  const database = { prepare: vi.fn(() => ({ get })) }
  return { continuous, database, get, reader: {}, publisher: {}, session: 'fixture-session',
    project: target.project, approvedBase: target.base, freeTierGeminiKey: 'fixture-only',
    stateDir: '/tmp/nirikshan-maintenance-fixture', runsDir: '/tmp/nirikshan-maintenance-fixture/runs',
    signal, inputReviewLimit: 16000 }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('maintenance host capability assembly', () => {
  it('keeps continuous repair model selection bound to explicit host authorization', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    const fixture = host(true)
    resolveTarget.mockResolvedValue(target)
    sonarIssues.mockResolvedValue({ issues: [] })
    const sessionWorker = maintenanceMonitor(fixture as never)
    const options = monitor.mock.calls[0]?.[0] as {
      authorization: unknown
      resolve: () => Promise<unknown>
      discover: (target: { project: string; branch: string }) => Promise<unknown>
      maintenance: (target: FixtureTarget) => Promise<unknown>
    }
    expect(options.authorization).toEqual({ base: target.base, ruleset: 30220912, continuous: true })
    expect(boundedGemini).toHaveBeenCalledWith(fixture.database, fixture.session, env.OMEGA_MODEL, fixture.freeTierGeminiKey)
    await expect(options.resolve()).resolves.toEqual(target)
    await expect(options.discover({ project: target.project, branch: target.branch })).resolves.toEqual([])
    resolveTarget.mockResolvedValueOnce({ ...target, base: 'b'.repeat(40) })
    await expect(options.resolve()).rejects.toThrow('unapproved-revision')
    sonarIssues.mockResolvedValueOnce(null)
    await expect(options.discover({ project: target.project, branch: target.branch })).rejects.toThrow('analysis-unavailable')
    expect(sessionWorker).toEqual({})
    await options.maintenance(target)
    expect(labPorts).toHaveBeenCalledWith(expect.objectContaining({ model: 'gpt-6-luna', session: fixture.session }), target)
  })

  it('refuses to assemble write capabilities when maintenance controls or approved revision do not match', () => {
    const fixture = host()
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    expect(() => maintenanceMonitor({ ...fixture, publisher: fixture.reader } as never)).toThrow('maintenance-preflight-blocked')
    vi.stubEnv('AUTONOMOUS_WRITES_ENABLED', 'false')
    expect(() => maintenanceMonitor(fixture as never)).toThrow('maintenance-preflight-blocked')
  })

  it('evaluates persisted stop state and the maintenance deadline without external calls', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    const fixture = host()
    const sessionWorker = maintenanceMonitor(fixture as never)
    const options = monitor.mock.calls[0]?.[0] as {
      authorization: unknown
      resolve: () => Promise<unknown>
      discover: (target: { project: string; branch: string }) => Promise<unknown>
      maintenance: (target: FixtureTarget) => Promise<unknown>
    }
    await options.maintenance(target)
    const labPortCall = labPorts.mock.calls.at(0)
    if (!labPortCall) throw new Error('missing lab-port fixture call')
    const stopCheck = (labPortCall[0] as { stopped: () => boolean }).stopped
    expect(stopCheck()).toBe(false)
    fixture.get.mockReturnValueOnce({ started_at: new Date(Date.now() - 390 * 60_000 - 1).toISOString(), stop_requested: 0 })
    expect(stopCheck()).toBe(true)
    fixture.get.mockReturnValueOnce({ started_at: new Date().toISOString(), stop_requested: 1 })
    expect(stopCheck()).toBe(true)
    fixture.get.mockReturnValueOnce(undefined)
    expect(stopCheck()).toBe(true)
    expect(sessionWorker).toEqual({})
  })
})
