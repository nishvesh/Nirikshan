import { afterEach, describe, expect, it, vi } from 'vitest'
import { Octokit } from 'octokit'
import { configuredTarget, findDraft, readAnalysis, readHead, resolveTarget } from '../server/adapters/github.ts'
import { allowedDiff } from '../server/adapters/sandbox.ts'
import { sonarIssues } from '../server/integrations.ts'
import { issue, head, target } from './fixture-crew.ts'

const env = { MAINTENANCE_REPOSITORY: 'pavannaveen60-collab/nirikshan-maintenance-lab',
  MAINTENANCE_REPOSITORY_ID: '1506790053', MAINTENANCE_BASE_BRANCH: 'lab', MAINTENANCE_SONAR_PROJECT_KEY: 'pavannaveen60-collab_nirikshan-maintenance-lab' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('target and draft reconciliation', () => {
  it('requires the exact configured lab and immutable identity', async () => {
    expect(configuredTarget({})).toBeNull()
    expect(configuredTarget(env)?.project).toBe(env.MAINTENANCE_SONAR_PROJECT_KEY)
    expect(configuredTarget({ ...env, MAINTENANCE_SONAR_PROJECT_KEY: 'unrelated' })).toBeNull()
    expect(configuredTarget({ ...env, MAINTENANCE_REPOSITORY_ID: '1503158069' })).toBeNull()
    expect(configuredTarget({ ...env, MAINTENANCE_REPOSITORY: 'someone/other' })).toBeNull()
    const github = new Octokit({ request: { fetch: async () => Response.json({ full_name: env.MAINTENANCE_REPOSITORY, id: 5 }) } })
    await expect(resolveTarget(github, env)).rejects.toThrow('target-identity-mismatch')
  })
  it('reuses exactly one matching draft and blocks an ambiguous or closed branch', async () => {
    const task = '1'.repeat(64)
    const pr = { state: 'open', draft: true, number: 3,
      head: { repo: { id: target.repositoryId }, sha: head, ref: `nirikshan/${task}` },
      base: { repo: { id: target.repositoryId }, sha: target.base, ref: target.branch } }
    const client = (response: unknown) => new Octokit({ request: { fetch: async () => Response.json(response) } })
    const draft = await findDraft(client([pr]), target, task, head)
    expect(draft?.number).toBe(3)
    expect(await readHead(client(pr), target, draft!)).toBe(head)
    await expect(findDraft(client([pr, pr]), target, task, head)).rejects.toThrow('draft-conflict')
    await expect(findDraft(client([{ ...pr, state: 'closed' }]), target, task, head)).rejects.toThrow('draft-conflict')
  })
})

describe('trusted PR check correlation', () => {
  const draft = { number: 7, repositoryId: target.repositoryId, head }
  const repo = { id: target.repositoryId }
  const check = { id: 45, name: 'SonarCloud Code Analysis', app: { slug: 'sonarqubecloud' }, status: 'completed',
    head_sha: head, details_url: `https://sonarcloud.io/dashboard?id=${target.project}&pullRequest=7`,
    output: { title: 'Quality Gate passed' }, conclusion: 'success', pull_requests: [{ number: 7,
      head: { sha: head, repo }, base: { repo, ref: target.branch, sha: target.base } }] }
  const result = (patch: object, companion: object = {}) => readAnalysis(new Octokit({ request: { fetch: async (url: string) => {
    const second = new URL(String(url)).searchParams.get('check_name') === 'SonarQube'
    return Response.json({ total_count: 1, check_runs: [second ? { ...check, name: 'SonarQube', id: 46, ...companion } : { ...check, ...patch }] })
  } } }), target, draft)
  it('withholds verification if the second required check is not green for this PR head', async () => {
    expect(await result({}, { conclusion: 'neutral' })).toBeNull()
    expect(await result({}, { head_sha: target.base })).toBeNull()
    expect(await result({}, { pull_requests: [] })).toBeNull()
  })
  it('retains the trusted check identity, not a fabricated analysis ID', async () => {
    expect(await result({})).toEqual({ checkId: 45, project: target.project, repositoryId: repo.id, pr: 7, head, gate: 'OK', check: 'success' })
    expect(await result({ output: { title: 'Quality Gate failed' }, conclusion: 'failure' })).toMatchObject({ gate: 'ERROR' })
  })
  it.each([{ app: { slug: 'imitator' } }, { status: 'queued' }, { head_sha: target.base }, { pull_requests: [] },
    { output: { title: 'Quality Gate not computed' } }, { conclusion: 'neutral' }, { details_url: check.details_url + '&branch=lab' },
    { details_url: check.details_url.replace('=7', '=8') }, { details_url: check.details_url.replace('sonarcloud.io', 'example.org') }])(
    'does not accept mismatched evidence: %j', async patch => expect(await result(patch)).toBeNull())
})

describe('Sonar issue pages', () => {
  it('does not call a host when missing credentials or given a different origin', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('SONAR_TOKEN', '')
    expect(await sonarIssues(target.project, 'lab')).toBeNull()
    vi.stubEnv('SONAR_TOKEN', 'test-only')
    vi.stubEnv('SONAR_HOST_URL', 'https://sonarcloud.io.untrusted.invalid')
    await expect(sonarIssues(target.project, 'lab')).rejects.toThrow('Unapproved')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('collects all pages and rejects a partial response', async () => {
    vi.stubEnv('SONAR_TOKEN', 'test-only')
    vi.stubEnv('SONAR_HOST_URL', 'https://sonarcloud.io')
    const page = (pageIndex: number, issues: unknown[]) => Response.json({ issues, paging: { total: 2, pageIndex } })
    const fetch = vi.fn().mockResolvedValueOnce(page(1, [issue])).mockResolvedValueOnce(page(2, [{ ...issue, key: 'second' }]))
    vi.stubGlobal('fetch', fetch)
    expect((await sonarIssues(target.project, 'lab'))?.issues).toHaveLength(2)
    expect(fetch.mock.calls[1][0]).toContain('p=2')
    fetch.mockResolvedValueOnce(page(1, []))
    await expect(sonarIssues(target.project, 'lab')).rejects.toThrow('Incomplete')
    fetch.mockResolvedValueOnce(new Response('private error detail', { status: 403 }))
    await expect(sonarIssues(target.project, 'lab')).rejects.toThrow(/^SonarQube returned 403$/)
  })
})

it('permits only a nonempty bounded single source diff, never binary, CI, credentials or extra files', () => {
  const path = 'src/window.js'
  const valid = `1\t1\t${path}\0`
  expect(allowedDiff(valid, path)).toBe(true)
  for (const diff of ['', `-\t-\t${path}\0`, `151\t0\t${path}\0`, `${valid}1\t0\t.env\0`,
    '3\t0\t.github/workflows/test.yml\0', '1\t0\tsrc/../.env\0']) expect(allowedDiff(diff, path)).toBe(false)
})
