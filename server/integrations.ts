import { Octokit } from 'octokit'
import { spawn } from 'node:child_process'

export function getGitHub() {
  if (!process.env.GITHUB_TOKEN) return null
  return new Octokit({ auth: process.env.GITHUB_TOKEN })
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

export async function sonarIssues(projectKey: string) {
  const token = process.env.SONAR_TOKEN
  if (!token || !projectKey) return null
  const base = (process.env.SONAR_HOST_URL || 'https://sonarcloud.io').replace(/\/$/, '')
  const response = await fetch(`${base}/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}&ps=100`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`SonarQube returned ${response.status}`)
  return response.json()
}

export async function omegaHealth() {
  const base = process.env.OMEGA_API_URL
  if (!base) return { configured: false, reachable: false }
  try {
    const response = await fetch(`${base}/health`)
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
    })
    let output = ''
    child.stdout?.on('data', (chunk) => { output += chunk.toString() })
    child.stderr?.on('data', (chunk) => { output += chunk.toString() })
    child.on('close', (code) => resolve({ available: code === 0, version: output.trim() || null }))
    child.on('error', () => resolve({ available: false, version: null }))
  })
}
