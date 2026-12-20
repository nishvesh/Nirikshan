import { describe, expect, it } from 'vitest'
import { omegaHealth, tirionAvailable } from '../server/integrations'

describe('integration health', () => {
  it('reports Omega as unconfigured instead of fabricating availability', async () => {
    delete process.env.OMEGA_API_URL
    expect(await omegaHealth()).toEqual({ configured: false, reachable: false })
  })

  it('reports a missing Tirion executable instead of claiming a repair', async () => {
    process.env.TIRION_BIN = '__nirikshan_missing_tirion__'
    expect(await tirionAvailable()).toEqual({ available: false, version: null })
  })
})
