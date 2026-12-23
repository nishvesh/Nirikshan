import { afterEach, describe, expect, it, vi } from 'vitest'
import { runWorker } from '../server/worker.ts'
import type { monitor } from '../server/omega/monitor.ts'
import type { resolveTarget } from '../server/adapters/github.ts'
import type { sonarIssues } from '../server/integrations.ts'

const target = { repository: 'fixture/repo', repositoryId: 42, branch: 'main', project: 'fixture_project' }
const resolved = { ...target, base: 'a'.repeat(40) }
const github = {} as NonNullable<ReturnType<typeof import('../server/integrations.ts').getGitHub>>
const env = { SONAR_TOKEN: 'fixture-sonar-token', MONITOR_ENABLED: 'true', AUTONOMOUS_WRITES_ENABLED: 'false' }
const db = {} as never
const resolve = vi.fn<typeof resolveTarget>().mockResolvedValue(resolved)
const discover = vi.fn<typeof sonarIssues>().mockResolvedValue({ issues: [] })
const baseOptions = () => ({ signal: new AbortController().signal, env, database: db, github, target,
  resolve, discover, createMonitor: vi.fn<typeof monitor>(), wait: vi.fn(async () => undefined), now: () => 10 })

afterEach(() => vi.clearAllMocks())

describe('worker loop with isolated monitor fixtures', () => {
  it('fails closed before creating a monitor when a preflight control is absent', async () => {
    const options = baseOptions()
    options.env = { ...env, AUTONOMOUS_WRITES_ENABLED: 'true' }
    await expect(runWorker(options)).rejects.toThrow('monitor-preflight-blocked')
    expect(options.createMonitor).not.toHaveBeenCalled()
  })

  it('stops cleanly and provides only the configured read-only scan callbacks', async () => {
    const options = baseOptions()
    const wake = vi.fn().mockResolvedValue({ status: 'stopped', next: 0 })
    options.createMonitor.mockReturnValue({ wake, stopping: () => false, pause: vi.fn() } as never)
    await expect(runWorker(options)).resolves.toBeUndefined()
    const monitorOptions = options.createMonitor.mock.calls[0][0]
    await expect(monitorOptions.resolve()).resolves.toEqual(resolved)
    await expect(monitorOptions.discover({ ...target, base: resolved.base })).resolves.toEqual([])
    expect(resolve).toHaveBeenCalledWith(github)
    expect(discover).toHaveBeenCalledWith(target.project, target.branch)
    expect(options.createMonitor).toHaveBeenCalledWith(expect.objectContaining({ stateDir: '.omega', runsDir: 'runs' }))
  })

  it('surfaces blocked workflows and unavailable Sonar reads without making monitor writes', async () => {
    const options = baseOptions()
    options.createMonitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'blocked', next: 0 }),
      stopping: () => false, pause: vi.fn() } as never)
    await expect(runWorker(options)).rejects.toThrow('workflow-blocked')
    options.createMonitor.mockClear()
    discover.mockResolvedValueOnce(null)
    options.createMonitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'stopped', next: 0 }),
      stopping: () => false, pause: vi.fn() } as never)
    const monitorOptions = options.createMonitor.mock.calls
    expect(monitorOptions).toHaveLength(0)
    await runWorker(options)
    await expect(options.createMonitor.mock.calls[0][0].discover({ ...target, base: resolved.base })).rejects.toThrow('sonar-unavailable')
  })

  it('waits only until the due time and resumes the worker without polling', async () => {
    const options = baseOptions()
    let wakeCount = 0
    let now = 10
    options.now = () => now
    const wake = vi.fn().mockImplementation(async () => ++wakeCount === 1
      ? { status: 'monitoring', next: 100 }
      : { status: 'stopped', next: 0 })
    options.createMonitor.mockReturnValue({ wake, stopping: () => false, pause: vi.fn() } as never)
    options.wait.mockImplementation(async () => { now = 100 })
    await runWorker(options)
    expect(options.wait).toHaveBeenCalledOnce()
    expect(options.wait).toHaveBeenCalledWith(90, undefined, { signal: options.signal })
    expect(wake).toHaveBeenCalledTimes(2)
  })

  it('stops waiting when monitoring is already requested to stop and propagates unexpected wait errors', async () => {
    const options = baseOptions()
    let count = 0
    const wake = vi.fn().mockImplementation(async () => ++count === 1
      ? { status: 'monitoring', next: 100 }
      : { status: 'stopped', next: 0 })
    options.createMonitor.mockReturnValue({ wake, stopping: () => true, pause: vi.fn() } as never)
    await runWorker(options)
    expect(options.wait).not.toHaveBeenCalled()
    options.createMonitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'monitoring', next: 100 }),
      stopping: () => false, pause: vi.fn() } as never)
    options.wait.mockRejectedValueOnce(new Error('fixture wait failed'))
    await expect(runWorker(options)).rejects.toThrow('fixture wait failed')
  })

  it('treats wait cancellation after operator abort as a pause, not an unexpected failure', async () => {
    const controller = new AbortController()
    const options = { ...baseOptions(), signal: controller.signal }
    const pause = vi.fn()
    options.createMonitor.mockReturnValue({ wake: vi.fn().mockResolvedValue({ status: 'monitoring', next: 100 }),
      stopping: () => false, pause } as never)
    options.wait.mockImplementation(async () => {
      controller.abort()
      throw new Error('abort fixture')
    })
    await expect(runWorker(options)).resolves.toBeUndefined()
    expect(pause).toHaveBeenCalledOnce()
  })

  it('pauses when the operator aborts during the scheduled wait', async () => {
    const controller = new AbortController()
    const options = { ...baseOptions(), signal: controller.signal }
    const pause = vi.fn()
    let woke = false
    const wake = vi.fn().mockImplementation(async () => {
      if (woke) return { status: 'stopped', next: 0 }
      woke = true
      return { status: 'monitoring', next: 100 }
    })
    options.createMonitor.mockReturnValue({ wake, stopping: () => false, pause } as never)
    options.wait.mockImplementation(async () => { controller.abort() })
    await runWorker(options)
    expect(options.wait).toHaveBeenCalledWith(90, undefined, { signal: controller.signal })
    expect(pause).toHaveBeenCalledOnce()
  })
})
