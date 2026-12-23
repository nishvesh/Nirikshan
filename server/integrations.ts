import { Octokit } from 'octokit'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { issueSchema, type Issue } from './domain/maintenance.ts'

export function getGitHub() {
  if (!process.env.GITHUB_TOKEN) return null
  return new Octokit({ auth: process.env.GITHUB_TOKEN, request: { timeout: 15000 } })
}

export async function githubRepos() {
  const github = getGitHub()
  if (!github) return []
  const { data } = await github.rest.repos.listForAuthenticatedUser({
    affiliation: 'owner,organization_member',
    sort: 'updated',
    per_page: 50,
  })
  return data.map((repo) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    private: repo.private,
    defaultBranch: repo.default_branch,
    updatedAt: repo.updated_at,
  }))
}

const pageSchema = z.object({
  paging: z.object({ total: z.int().min(0).max(10000), pageIndex: z.int().positive() }),
  issues: issueSchema.array().max(100),
})

export async function sonarIssues(projectKey: string, branch: string) {
  const token = process.env.SONAR_TOKEN
  if (!token || !projectKey || !branch) return null
  const base = (process.env.SONAR_HOST_URL || 'https://sonarcloud.io').replace(/\/$/, '')
  if (base !== 'https://sonarcloud.io') throw new Error('Unapproved SonarQube host')
  const issues: Issue[] = []
  let expected: number | undefined
  for (let page = 1; page <= 100; page++) {
    const params = new URLSearchParams({ componentKeys: projectKey, branch, resolved: 'false', ps: '100', p: String(page) })
    const response = await fetch(`${base}/api/issues/search?${params}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), redirect: 'error',
    })
    if (!response.ok) throw Object.assign(new Error(`SonarQube returned ${response.status}`), { status: response.status })
    const data = pageSchema.parse(await response.json())
    expected ??= data.paging.total
    if (data.paging.pageIndex !== page || data.paging.total !== expected ||
      data.issues.some(issue => !issue.component.startsWith(`${projectKey}:`))) throw new Error('Inconsistent SonarQube page')
    issues.push(...data.issues)
    if (issues.length === expected && new Set(issues.map(issue => issue.key)).size === expected) return { issues }
    if (!data.issues.length || issues.length >= expected) break
  }
  throw new Error('Incomplete SonarQube result')
}

export async function omegaHealth() {
  const base = process.env.OMEGA_API_URL
  if (!base) return { configured: false, reachable: false }
  try {
    const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000), redirect: 'error' })
    return { configured: true, reachable: response.ok, status: response.status }
  } catch {
    return { configured: true, reachable: false, status: 0 }
  }
}

export function tirionAvailable() {
  return new Promise<{ available: boolean; version: string | null }>((resolve) => {
    const child = spawn(process.env.TIRION_BIN || 'tirion', ['--version'], {
      timeout: 5000,
      shell: false,
      env: { PATH: process.env.PATH, HOME: process.env.HOME },
    })
    let output = ''
    child.stdout?.on('data', (chunk) => { output += chunk.toString() })
    child.stderr?.resume()
    child.on('close', (code) => resolve({ available: code === 0, version: output.trim() || null }))
    child.on('error', () => resolve({ available: false, version: null }))
  })
}
