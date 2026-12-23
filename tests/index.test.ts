import { beforeEach, describe, expect, it, vi } from 'vitest'

const listen = vi.hoisted(() => vi.fn())
vi.mock('../server/app.ts', () => ({ default: { listen } }))

describe('API process entrypoint', () => {
  beforeEach(() => {
    vi.resetModules()
    listen.mockClear()
  })

  it('uses the configured loopback port and the safe default when unset', async () => {
    vi.stubEnv('PORT', '4100')
    const configuredEntry = '../server/index.ts?configured-port'
    await import(configuredEntry)
    expect(listen).toHaveBeenCalledWith(4100, '127.0.0.1', expect.any(Function))
    vi.unstubAllEnvs()
    const defaultEntry = '../server/index.ts?default-port'
    await import(defaultEntry)
    expect(listen).toHaveBeenCalledWith(3001, '127.0.0.1', expect.any(Function))
  })
})
