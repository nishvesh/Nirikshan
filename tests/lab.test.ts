import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Octokit } from 'octokit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { labPorts } from '../server/adapters/lab.ts'
import { git, validateLab } from '../server/adapters/sandbox.ts'
import { prioritize } from '../server/domain/maintenance.ts'
import { maintenanceMonitor } from '../server/omega/maintenance.ts'
import { authorizeOnce } from '../server/omega/launch.ts'
import { brief } from '../server/reports/brief.ts'
import { sonarIssues } from '../server/integrations.ts'

vi.mock('../server/integrations.ts', () => ({ sonarIssues: vi.fn() }))

vi.mock('../server/adapters/sandbox.ts', () => ({ git: vi.fn(), validateLab: vi.fn() }))
const target = { repository: 'pavannaveen60-collab/nirikshan-maintenance-lab', repositoryId: 1506790053,
  branch: 'lab', project: 'pavannaveen60-collab_nirikshan-maintenance-lab', base: 'a'.repeat(40) }
const head = 'b'.repeat(40)
const tree = 'c'.repeat(40)
const [item] = prioritize(target, [{ key: 'one', component: `${target.project}:src/window.js`, type: 'CODE_SMELL',
  rule: 'javascript:S1125', severity: 'MINOR', line: 1 }])
const candidate = { head, task: item.task, base: target.base, alias: `nir-${item.task}`, session: 'sess_1234', status: 'success' as const }
const repo = { id: target.repositoryId, full_name: target.repository }
const branch = `nirikshan/${item.task}`
const pr = { number: 3, draft: true, state: 'open', head: { repo, ref: branch, sha: head }, base: { repo, ref: target.branch, sha: target.base } }
let db: Database.Database
let dir: string

beforeEach(() => {
  db = new Database(':memory:')
  dir = mkdtempSync(join(tmpdir(), 'nir-lab-'))
  vi.stubEnv('MAINTENANCE_REPOSITORY', target.repository)
  vi.stubEnv('MAINTENANCE_REPOSITORY_ID', String(target.repositoryId))
  vi.stubEnv('MAINTENANCE_BASE_BRANCH', target.branch)
  vi.stubEnv('MAINTENANCE_SONAR_PROJECT_KEY', target.project)
  vi.stubEnv('AUTONOMOUS_WRITES_ENABLED', 'false')
  vi.stubEnv('SONAR_TOKEN', '')
  vi.mocked(git).mockImplementation((_root, args) => {
    if (args[0] === 'rev-parse') return target.base
    if (args.includes('--format=%T')) return tree
    if (args.includes('--format=%ct')) return '1760000000'
    if (args[0] === 'show') return 'return !paused'
    return ''
  })
  vi.mocked(validateLab).mockReturnValue('passed')
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true })
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

function lab(protectedBase = true, commit = head, overrides: { detail?: object; omit?: string; strict?: boolean; contexts?: string[] } = {}) {
  const writes: { path: string; body: Record<string, unknown> }[] = []
  let published = false
  const request: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname.slice(`/repos/${target.repository}`.length)
    if (init?.method === 'POST') {
      writes.push({ path, body: JSON.parse(String(init.body)) })
      if (path === '/git/trees') return Response.json({ sha: tree })
      if (path === '/git/commits') return Response.json({ sha: commit })
      if (path === '/git/refs') return Response.json({})
      if (path === '/pulls') { published = true; return Response.json(pr) }
    } else {
      if (!path) return Response.json(repo)
      if (path === '/branches/lab') return Response.json({ name: 'lab', commit: { sha: target.base } })
      if (path === '/rules/branches/lab') return Response.json([
        { type: 'deletion' }, { type: 'non_fast_forward' },
        { type: 'pull_request', parameters: { required_approving_review_count: Number(protectedBase) } },
        { type: 'required_status_checks', parameters: { strict_required_status_checks_policy: overrides.strict ?? true,
          required_status_checks: (overrides.contexts ?? ['SonarCloud Code Analysis', 'SonarQube']).map(context => ({ context })) } },
      ].map(rule => ({ ...rule, ruleset_id: rule.type === overrides.omit ? 99 : 30220912,
        ruleset_source_type: 'Repository', ruleset_source: target.repository })))
      if (path === '/rulesets/30220912') return Response.json({ id: 30220912, source_type: 'Repository', source: target.repository,
        target: 'branch', enforcement: 'active', bypass_actors: [], ...overrides.detail })
      if (path === `/commits/${target.base}/check-runs`) return Response.json({ total_count: 1, check_runs: [{
        id: 3, head_sha: target.base, name: 'SonarCloud Code Analysis', app: { slug: 'sonarqubecloud' },
        details_url: `https://sonarcloud.io/dashboard?id=${target.project}&branch=lab`,
        status: 'completed', conclusion: 'success', output: { title: 'Quality Gate passed' } }] })
      if (path === `/git/commits/${target.base}`) return Response.json({ tree: { sha: 'd'.repeat(40) } })
      if (path === '/pulls') return Response.json(published ? [pr] : [])
    }
    throw new Error(`unexpected mock request ${path}`)
  }
  const client = () => new Octokit({ request: { fetch: request }, retry: { enabled: false }, throttle: { enabled: false } })
  const host = { reader: client(), publisher: client(), stateDir: dir, session: 'fixture', database: db,
    stopped: () => false, inputReviewLimit: 5000 }
  return { host, writes }
}

describe('lab-only publication boundary with offline GitHub, Git and Docker', () => {
  it('requires a complete session-specific authorization with independent credentials and returns no secrets', () => {
    const session = '4f408400-6be3-4b47-9cde-9f7669f1be0e'
    const args = ['--authorize-lab-draft', session, target.base, '--confirmed-free-tier']
    const config = { MAINTENANCE_REPOSITORY: target.repository, MAINTENANCE_REPOSITORY_ID: String(target.repositoryId),
      MAINTENANCE_BASE_BRANCH: target.branch, MAINTENANCE_SONAR_PROJECT_KEY: target.project,
      GITHUB_TOKEN: 'mock-reader', GITHUB_PUBLISHER_TOKEN: 'mock-publisher', SONAR_TOKEN: 'mock-sonar', GEMINI_API_KEY: 'mock-gemini',
      OMEGA_MODEL: 'gemini:gemini-3.5-flash-lite', MONITOR_ENABLED: 'true', AUTONOMOUS_WRITES_ENABLED: 'true' }
    expect(authorizeOnce(args, config)).toEqual({ session, approvedBase: target.base, project: target.project })
    for (const patch of [{ MONITOR_ENABLED: 'false' }, { AUTONOMOUS_WRITES_ENABLED: 'false' }, { GITHUB_PUBLISHER_TOKEN: '' },
      { GITHUB_PUBLISHER_TOKEN: ' mock-reader ' }, { GEMINI_API_KEY: '' }, { OMEGA_MODEL: 'another-model' }]) {
      expect(() => authorizeOnce(args, { ...config, ...patch })).toThrow('one-shot-authorization-denied')
    }
    for (const argv of [[], args.slice(0, 3), [...args, '--loop'], [args[0], session, 'main', args[3]]]) {
      expect(() => authorizeOnce(argv, config)).toThrow('one-shot-authorization-denied')
    }
  })
  it('refuses to construct a live maintenance session without explicit authorization and a verified route', () => {
    const { host } = lab()
    const config = { ...host, signal: new AbortController().signal, project: target.project, approvedBase: target.base, freeTierGeminiKey: '', runsDir: dir }
    expect(() => maintenanceMonitor(config)).toThrow('maintenance-preflight-blocked')
    vi.stubEnv('AUTONOMOUS_WRITES_ENABLED', 'true')
    vi.stubEnv('SONAR_TOKEN', 'test-only')
    vi.stubEnv('MONITOR_ENABLED', 'true')
    expect(() => maintenanceMonitor({ ...config, inputReviewLimit: 0 })).toThrow('maintenance-preflight-blocked')
    expect(() => maintenanceMonitor(config)).toThrow('approved-provider-missing')
  })
  it('finishes an authorized empty scan with real Omega persistence but no source fetch, model call or write', async () => {
    vi.stubEnv('DATABASE_PATH', ':memory:')
    vi.stubEnv('MONITOR_ENABLED', 'true')
    vi.stubEnv('AUTONOMOUS_WRITES_ENABLED', 'true')
    vi.stubEnv('SONAR_TOKEN', 'mock-sonar')
    vi.stubEnv('OMEGA_MODEL', 'gemini:gemini-3.5-flash-lite')
    vi.mocked(sonarIssues).mockResolvedValueOnce({ issues: [] })
    const { db: store } = await import('../server/db.ts')
    const { host, writes } = lab()
    const session = '4f408400-6be3-4b47-9cde-9f7669f1be0e'
    try {
      store.prepare("INSERT INTO sessions VALUES(?, 'offline', ?, 'pending','now',NULL,'now')").run(session, target.repository)
      const options = { ...host, session, database: store, project: target.project, approvedBase: target.base,
        freeTierGeminiKey: 'mock-only', signal: new AbortController().signal, runsDir: join(dir, 'runs') }
      const cycle = maintenanceMonitor(options)
      expect((await cycle.wake()).status).toBe('completed')
      expect(brief(store, session)).toMatchObject({ session: { status: 'stopped' }, scans: 1, open: 0, attempts: 0, verified: 0 })
      expect(store.prepare('SELECT * FROM gemini_calls').all()).toHaveLength(0)
      expect(store.prepare('SELECT * FROM crew_operations').all()).toHaveLength(0)
      expect(() => maintenanceMonitor(options)).toThrow('unauthorized-session')
      expect(git).not.toHaveBeenCalled()
      expect(writes).toHaveLength(0)
    } finally { store.close() }
  })
  it('requires human review protection before fetching source', async () => {
    const { host } = lab(false)
    await expect(labPorts(host, target)).rejects.toThrow('lab-protection-unverified')
    expect(git).not.toHaveBeenCalled()
  })
  it.each([{ omit: 'deletion' }, { omit: 'non_fast_forward' }, { strict: false }, { contexts: ['SonarQube'] },
    { contexts: ['SonarCloud Code Analysis'] }, { detail: { enforcement: 'evaluate' } }, { detail: { bypass_actors: undefined } },
    { detail: { bypass_actors: [{ actor_type: 'RepositoryRole' }] } }, { detail: { source: 'another/repo' } }])(
    'rejects incomplete or ineffective lab protection %j', async overrides => {
      const { host, writes } = lab(true, head, overrides)
      await expect(labPorts(host, target)).rejects.toThrow('lab-protection-unverified')
      expect(writes).toHaveLength(0)
      expect(git).not.toHaveBeenCalled()
    })
  it('publishes only the validated head as a draft and does not publish again during reconciliation', async () => {
    const { host, writes } = lab()
    const ports = await labPorts(host, target)
    await expect(ports.draft(candidate, false)).rejects.toThrow('missing-validation')
    expect(await ports.validate(item, candidate)).toBe('passed')
    expect(await ports.draft(candidate, true)).toBeNull()
    expect(writes).toHaveLength(0)
    const draft = await ports.draft(candidate, false)
    expect(draft).toEqual({ number: 3, repositoryId: target.repositoryId, head })
    expect(await ports.draft(candidate, true)).toEqual(draft)
    expect(writes.map(w => w.path)).toEqual(['/git/trees', '/git/commits', '/git/refs', '/pulls'])
    expect(writes[2].body).toEqual({ sha: head, ref: `refs/heads/${branch}` })
    expect(writes[3].body).toMatchObject({ head: branch, base: 'lab', draft: true })
  })
  it('creates no ref if the remote commit differs from the tested one', async () => {
    const { host, writes } = lab(true, target.base)
    const ports = await labPorts(host, target)
    await ports.validate(item, candidate)
    await expect(ports.draft(candidate, false)).rejects.toThrow('commit-mismatch')
    expect(writes.map(w => w.path)).toEqual(['/git/trees', '/git/commits'])
  })
})
