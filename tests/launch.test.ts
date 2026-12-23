import { afterEach, describe, expect, it, vi } from 'vitest'

const maintenanceMonitor = vi.hoisted(() => vi.fn())
vi.mock('../server/omega/maintenance.ts', () => ({ maintenanceMonitor }))

import { launchOnce } from '../server/omega/launch.ts'

const session = '4f408400-6be3-4b47-9cde-9f7669f1be0e'
const base = 'a'.repeat(40)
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
  vi.clearAllMocks()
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
