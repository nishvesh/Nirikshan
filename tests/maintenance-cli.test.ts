import { afterEach, describe, expect, it, vi } from 'vitest'

const session = '4f408400-6be3-4b47-9cde-9f7669f1be0e'
const base = 'a'.repeat(40)
const args = [session, base, '--confirmed-read-only']
const savedArgv = [...process.argv]
let close = vi.fn()
let authorizeContinuous = vi.fn()
let launchContinuous = vi.fn()
let authorizeTrial = vi.fn()
let launchTrial = vi.fn()

async function importCli(path: string, runArgs: string[]) {
  vi.stubEnv('DOTENV_CONFIG_PATH', '/dev/null')
  process.argv = [process.execPath, path, ...runArgs]
  vi.doMock('../server/db.ts', () => ({ db: { close } }))
  vi.doMock('../server/omega/launch.ts', () => ({ authorizeContinuous, launchContinuous, authorizeTrial, launchTrial }))
  await import(path)
}

function prepare() {
  close = vi.fn()
  authorizeContinuous = vi.fn()
  launchContinuous = vi.fn(async () => ({ session, status: 'stopped' }))
  authorizeTrial = vi.fn()
  launchTrial = vi.fn(async () => ({ session, status: 'stopped' }))
  process.exitCode = 0
  vi.spyOn(process, 'once').mockReturnThis()
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
}

afterEach(() => {
  process.argv = [...savedArgv]
  process.exitCode = 0
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.doUnmock('../server/db.ts')
  vi.doUnmock('../server/omega/launch.ts')
  vi.resetModules()
})

describe('offline maintenance CLI wrappers', () => {
  it('runs the authorized trial wrapper only through mocked authorization and launch functions', async () => {
    prepare()
    await importCli('../scripts/maintenance-trial.ts?stopped-trial', ['--trial', ...args])
    expect(authorizeTrial).toHaveBeenCalledWith(['--trial', ...args])
    expect(launchTrial).toHaveBeenCalledWith(expect.anything(), ['--trial', ...args], expect.any(AbortSignal))
    expect(close).toHaveBeenCalledOnce()
    expect(console.log).toHaveBeenCalledWith(JSON.stringify({ session, status: 'stopped' }))
  })

  it('sets a failing exit code for a non-stopped continuous outcome and closes its database', async () => {
    prepare()
    launchContinuous.mockResolvedValue({ session, status: 'backoff' })
    await importCli('../scripts/maintenance-continuous.ts?backoff-continuous', ['--continuous', ...args])
    expect(authorizeContinuous).toHaveBeenCalledWith(['--continuous', ...args])
    expect(process.exitCode).toBe(1)
    expect(close).toHaveBeenCalledOnce()
  })

  it('covers the non-stopped trial result status without starting an external maintenance action', async () => {
    prepare()
    launchTrial.mockResolvedValue({ session, status: 'blocked' })
    await importCli('../scripts/maintenance-trial.ts?blocked-trial', ['--trial', ...args])
    expect(process.exitCode).toBe(1)
    expect(close).toHaveBeenCalledOnce()
  })

  it('covers a normal stopped continuous result without setting a failure exit code', async () => {
    prepare()
    launchContinuous.mockResolvedValue({ session, status: 'stopped' })
    await importCli('../scripts/maintenance-continuous.ts?stopped-continuous', ['--continuous', ...args])
    expect(process.exitCode).toBe(0)
    expect(close).toHaveBeenCalledOnce()
  })

  it('reports a blocked trial authorization without opening the database', async () => {
    prepare()
    authorizeTrial.mockImplementation(() => { throw new Error('fixture denial') })
    await importCli('../scripts/maintenance-trial.ts?denied-trial', ['bad'])
    expect(console.error).toHaveBeenCalledWith('Read-only trial blocked. Check trial authorization, lab target and reader credentials.')
    expect(process.exitCode).toBe(1)
    expect(close).not.toHaveBeenCalled()
  })

  it('closes the continuous database after a launcher exception and reports only a generic block', async () => {
    prepare()
    launchContinuous.mockRejectedValue(new Error('fixture failure'))
    await importCli('../scripts/maintenance-continuous.ts?failed-continuous', ['--continuous', ...args])
    expect(close).toHaveBeenCalledOnce()
    expect(console.error).toHaveBeenCalledWith('Continuous maintenance blocked. Check authorization, target, credentials and session evidence.')
  })
})
