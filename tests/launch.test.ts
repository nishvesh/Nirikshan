import { afterEach, describe, expect, it, vi } from 'vitest'

const maintenanceMonitor = vi.hoisted(() => vi.fn())
const monitor = vi.hoisted(() => vi.fn())
const resolveTarget = vi.hoisted(() => vi.fn())
const sonarIssues = vi.hoisted(() => vi.fn(async () => ({ issues: [] })))
vi.mock('../server/omega/maintenance.ts', () => ({ maintenanceMonitor }))
vi.mock('../server/omega/monitor.ts', () => ({ monitor }))
vi.mock('../server/adapters/github.ts', async importOriginal => ({ ...(await importOriginal<typeof import('../server/adapters/github.ts')>()), resolveTarget }))
vi.mock('../server/integrations.ts', async importOriginal => ({ ...(await importOriginal<typeof import('../server/integrations.ts')>()), sonarIssues }))

import { authorizeContinuous, authorizeTrial, launchContinuous, launchOnce, launchTrial, runUntilStopped } from '../server/omega/launch.ts'

const session = '4f408400-6be3-4b47-9cde-9f7669f1be0e'
const base = 'a'.repeat(40)
const targetFixture = { repositoryId: 1506790053, repository: 'pavannaveen60-collab/nirikshan-maintenance-lab',
  branch: 'lab', project: 'pavannaveen60-collab_nirikshan-maintenance-lab', base }
const env = {
  MAINTENANCE_REPOSITORY: 'pavannaveen60-collab/nirikshan-maintenance-lab',
  MAINTENANCE_REPOSITORY_ID: '1506790053',
  MAINTENANCE_BASE_BRANCH: 'lab',
  MAINTENANCE_SONAR_PROJECT_KEY: 'pavannaveen60-collab_nirikshan-maintenance-lab',
  MONITOR_ENABLED: 'true', AUTONOMOUS_WRITES_ENABLED: 'true',
  GITHUB_TOKEN: 'read-fixture-token', GITHUB_PUBLISHER_TOKEN: 'publish-fixture-token',
  SONAR_TOKEN: 'sonar-fixture-token', GEMINI_API_KEY: 'model-fixture-token', OMEGA_MODEL: 'gemini:gemini-3.5-flash-lite',
}
const args = ['--authorize-lab-draft', session, base, '--confirmed-free-tier']

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('continuous authorization', () => {
  it('requires writes to remain disabled for the separate read-only trial authorization', () => {
    const trialEnv = { ...env, AUTONOMOUS_WRITES_ENABLED: 'false' }
    expect(authorizeTrial(['--authorize-lab-monitor-trial', session, base, '--confirmed-read-only'], trialEnv))
      .toMatchObject({ session, approvedBase: base })
    expect(() => authorizeTrial(['--authorize-lab-monitor-trial', session, base, '--confirmed-read-only'], env))
      .toThrow('trial-authorization-denied')
  })

  it('dispatches the durable worker repeatedly until a stop signal is observed', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    const controller = new AbortController()
    const wake = vi.fn(async () => {
      controller.abort()
      return { status: 'completed', next: Date.now() }
    })
    maintenanceMonitor.mockReturnValue({ wake, stopping: () => false, pause: vi.fn() })
    await expect(launchContinuous({} as never,
      ['--authorize-continuous-lab-draft', session, base, '--confirmed-free-tier'], controller.signal))
      .resolves.toEqual({ session, status: 'stopped' })
    expect(wake).toHaveBeenCalledOnce()
    expect(maintenanceMonitor).toHaveBeenCalledWith(expect.objectContaining({
      continuous: true, session, approvedBase: base,
    }))
  })

  it('checks persisted stop state during waits in chunks no longer than five seconds', async () => {
    vi.useFakeTimers()
    try {
      const wake = vi.fn().mockResolvedValueOnce({ status: 'completed', next: Date.now() + 12_000 })
        .mockResolvedValueOnce({ status: 'stopped', next: Date.now() })
      const stopping = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValueOnce(true)
      const run = runUntilStopped({ wake, stopping, pause: vi.fn() }, new AbortController().signal)
      await vi.advanceTimersByTimeAsync(10_000)
      await expect(run).resolves.toBe('stopped')
      expect(stopping).toHaveBeenCalledTimes(3)
      expect(wake).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('persists a pause and removes its abort listener when interrupted during a wait', async () => {
    vi.useFakeTimers()
    try {
      const controller = new AbortController()
      const wake = vi.fn().mockResolvedValue({ status: 'completed', next: Date.now() + 60_000 })
      const pause = vi.fn()
      const remove = vi.spyOn(controller.signal, 'removeEventListener')
      const run = runUntilStopped({ wake, stopping: () => false, pause }, controller.signal)
      await vi.advanceTimersByTimeAsync(0)
      controller.abort()
      await expect(run).resolves.toBe('stopped')
      expect(pause).toHaveBeenCalledOnce()
      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
      expect(wake).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })

  it('requires the dedicated command and binds session/base to the same exact lab preflight', () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    expect(authorizeContinuous(['--authorize-continuous-lab-draft', session, base, '--confirmed-free-tier']))
      .toMatchObject({ session, approvedBase: base, continuous: true })
    expect(() => authorizeContinuous(args)).toThrow('continuous-authorization-denied')
    expect(() => authorizeContinuous(['--authorize-continuous-lab-draft', session, base, '--confirmed-free-tier', '--loop']))
      .toThrow('continuous-authorization-denied')
  })

  it('wakes once when persisted stop state is already present', async () => {
    const wake = vi.fn().mockResolvedValue({ status: 'stopped', next: Date.now() })
    const stopping = vi.fn(() => true)
    await expect(runUntilStopped({ wake, stopping, pause: vi.fn() }, new AbortController().signal)).resolves.toBe('stopped')
    expect(stopping).toHaveBeenCalledOnce()
    expect(wake).toHaveBeenCalledOnce()
  })

  it('stops or pauses immediately for terminal statuses and an already-aborted signal', async () => {
    for (const status of ['stopped', 'blocked']) {
      const wake = vi.fn().mockResolvedValue({ status, next: Date.now() + 60_000 })
      const worker = { wake, stopping: () => false, pause: vi.fn() }
      await expect(runUntilStopped(worker, new AbortController().signal)).resolves.toBe(status)
      expect(wake).toHaveBeenCalledOnce()
    }
    const wake = vi.fn()
    const pause = vi.fn()
    const controller = new AbortController()
    controller.abort()
    await expect(runUntilStopped({ wake, stopping: () => false, pause }, controller.signal)).resolves.toBe('stopped')
    expect(wake).not.toHaveBeenCalled()
    expect(pause).toHaveBeenCalledOnce()
  })

  it('only permits explicit trial read authorization and rejects write credentials or a changed host', () => {
    const trialArgs = ['--authorize-lab-monitor-trial', session, base, '--confirmed-read-only']
    const trialEnv = { ...env, AUTONOMOUS_WRITES_ENABLED: 'false' }
    expect(authorizeTrial(trialArgs, trialEnv)).toMatchObject({ session, approvedBase: base, project: env.MAINTENANCE_SONAR_PROJECT_KEY })
    for (const patch of [{ AUTONOMOUS_WRITES_ENABLED: 'true' }, { SONAR_TOKEN: '' }, { GITHUB_TOKEN: '' },
      { SONAR_HOST_URL: 'https://sonar.invalid' }]) {
      expect(() => authorizeTrial(trialArgs, { ...trialEnv, ...patch })).toThrow('trial-authorization-denied')
    }
    expect(() => authorizeTrial([...trialArgs, '--loop'], trialEnv)).toThrow('trial-authorization-denied')
  })

  it('binds an offline trial launch to its approved revision and read-only callbacks', async () => {
    const trialEnv = { ...env, AUTONOMOUS_WRITES_ENABLED: 'false' }
    for (const [key, value] of Object.entries(trialEnv)) vi.stubEnv(key, value)
    resolveTarget.mockResolvedValue(targetFixture)
    sonarIssues.mockResolvedValue({ issues: [] })
    const wake = vi.fn().mockResolvedValue({ status: 'stopped', next: 0 })
    monitor.mockReturnValue({ wake, stopping: () => false, pause: vi.fn() })
    const result = await launchTrial({} as never,
      ['--authorize-lab-monitor-trial', session, base, '--confirmed-read-only'], new AbortController().signal)
    expect(result).toEqual({ session, status: 'stopped' })
    const options = monitor.mock.calls[0][0]
    expect(options).toMatchObject({ authorization: { base, trial: true }, windowMs: 30 * 60_000 })
    await expect(options.resolve()).resolves.toMatchObject({ base })
    await expect(options.discover(targetFixture)).resolves.toEqual([])
    expect(sonarIssues).toHaveBeenCalledWith(targetFixture.project, targetFixture.branch)
    expect(wake).toHaveBeenCalledOnce()
  })

  it('refuses trial start and subsequent resolution when the approved revision has changed', async () => {
    for (const [key, value] of Object.entries({ ...env, AUTONOMOUS_WRITES_ENABLED: 'false' })) vi.stubEnv(key, value)
    resolveTarget.mockResolvedValueOnce({ ...targetFixture, base: 'b'.repeat(40) })
    const trialArgs = ['--authorize-lab-monitor-trial', session, base, '--confirmed-read-only']
    await expect(launchTrial({} as never, trialArgs, new AbortController().signal)).rejects.toThrow('unapproved-revision')
    expect(monitor).not.toHaveBeenCalled()
    resolveTarget.mockResolvedValueOnce(targetFixture).mockResolvedValueOnce({ ...targetFixture, base: 'b'.repeat(40) })
    monitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'stopped', next: 0 }), stopping: () => false, pause: vi.fn() })
    await launchTrial({} as never, trialArgs, new AbortController().signal)
    await expect(monitor.mock.calls.at(-1)?.[0].resolve()).rejects.toThrow('unapproved-revision')
  })
})

describe('one-shot launch orchestration', () => {
  it('rejects an aborted operator request before constructing maintenance ports', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    await expect(launchOnce({} as never, args, AbortSignal.abort())).rejects.toThrow('launch-cancelled')
    expect(maintenanceMonitor).not.toHaveBeenCalled()
  })

  it('runs one mocked wake and returns only session, status, and a retry time for backoff', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    const wake = vi.fn().mockResolvedValue({ status: 'backoff', next: 1_800_000_000_000 })
    maintenanceMonitor.mockReturnValue({ wake })
    const result = await launchOnce({} as never, args, new AbortController().signal)
    expect(result).toEqual({ session, status: 'backoff', retryAt: '2027-01-15T08:00:00.000Z' })
    expect(wake).toHaveBeenCalledOnce()
    expect(maintenanceMonitor).toHaveBeenCalledWith(expect.objectContaining({
      session, approvedBase: base, project: env.MAINTENANCE_SONAR_PROJECT_KEY,
      database: expect.anything(), signal: expect.anything(), freeTierGeminiKey: env.GEMINI_API_KEY, inputReviewLimit: 16000,
    }))
  })

  it('omits retry metadata for terminal outcomes', async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
    maintenanceMonitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'completed', next: 0 }) })
    expect(await launchOnce({} as never, args, new AbortController().signal)).toEqual({ session, status: 'completed', retryAt: undefined })
  })
})
