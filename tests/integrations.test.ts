import { afterEach, describe, expect, it, vi } from 'vitest'
import { githubRepos, omegaHealth, sonarIssues, tirionAvailable } from '../server/integrations'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('integration health', () => {
  it('reports Omega as unconfigured instead of fabricating availability', async () => {
    vi.stubEnv('OMEGA_API_URL', '')
    expect(await omegaHealth()).toEqual({ configured: false, reachable: false })
  })

  it('returns an empty repository list without exposing an absent GitHub credential', async () => {
    vi.stubEnv('GITHUB_TOKEN', '')
    await expect(githubRepos()).resolves.toEqual([])
  })

  it('does not query Sonar without explicit read credentials and rejects unapproved hosts', async () => {
    vi.stubEnv('SONAR_TOKEN', '')
    await expect(sonarIssues('fixture_project', 'main')).resolves.toBeNull()
    vi.stubEnv('SONAR_TOKEN', 'fixture-only')
    vi.stubEnv('SONAR_HOST_URL', 'https://sonar.invalid')
    await expect(sonarIssues('fixture_project', 'main')).rejects.toThrow('Unapproved SonarQube host')
  })

  it('parses one complete Sonar page using the expected read-only request shape', async () => {
    vi.stubEnv('SONAR_TOKEN', 'fixture-only')
    vi.stubEnv('SONAR_HOST_URL', '')
    const issue = { key: 'fixture-one', component: 'fixture_project:src/main.ts', type: 'CODE_SMELL', severity: 'MINOR', rule: 'typescript:S1125', line: 1 }
    const fetchMock = vi.fn(async () => Response.json({ paging: { total: 1, pageIndex: 1 }, issues: [issue] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(sonarIssues('fixture_project', 'main')).resolves.toEqual({ issues: [issue] })
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('componentKeys=fixture_project'), expect.objectContaining({
      redirect: 'error', headers: { Authorization: 'Bearer fixture-only' },
    }))
  })

  it('rejects remote Sonar failures, inconsistent pages, and incomplete duplicate results', async () => {
    vi.stubEnv('SONAR_TOKEN', 'fixture-only')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    await expect(sonarIssues('fixture_project', 'main')).rejects.toMatchObject({ status: 503 })
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ paging: { total: 1, pageIndex: 2 }, issues: [] })))
    await expect(sonarIssues('fixture_project', 'main')).rejects.toThrow('Inconsistent SonarQube page')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ paging: { total: 2, pageIndex: 1 }, issues: [
      { key: 'duplicate', component: 'fixture_project:src/main.ts' }, { key: 'duplicate', component: 'fixture_project:src/main.ts' },
    ] })))
    await expect(sonarIssues('fixture_project', 'main')).rejects.toThrow('Incomplete SonarQube result')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ paging: { total: 1, pageIndex: 1 },
      issues: [{ key: 'out-of-scope', component: 'elsewhere:src/main.ts' }] })))
    await expect(sonarIssues('fixture_project', 'main')).rejects.toThrow('Inconsistent SonarQube page')
  })

  it('reports configured Omega reachability for successful and failed health requests', async () => {
    vi.stubEnv('OMEGA_API_URL', 'http://omega.fixture')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    await expect(omegaHealth()).resolves.toMatchObject({ configured: true, reachable: true, status: 204 })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('fixture offline') }))
    await expect(omegaHealth()).resolves.toEqual({ configured: true, reachable: false, status: 0 })
  })

  it('reports a missing Tirion executable instead of claiming a repair', async () => {
    vi.stubEnv('TIRION_BIN', '__nirikshan_missing_tirion__')
    expect(await tirionAvailable()).toEqual({ available: false, version: null })
  })
})
