import type { Octokit } from 'octokit'
import { z } from 'zod'
import { analysisSchema, authorization, sha, type Draft, type Target } from '../domain/maintenance.ts'

export const labProject = 'pavannaveen60-collab_nirikshan-maintenance-lab'
export const labRuleset = 30220912
const requiredChecks = ['SonarCloud Code Analysis', 'SonarQube']

export function configuredTarget(env = process.env) {
  const authorized = authorization.safeParse({
    repository: env.MAINTENANCE_REPOSITORY, repositoryId: Number(env.MAINTENANCE_REPOSITORY_ID),
    branch: env.MAINTENANCE_BASE_BRANCH, project: env.MAINTENANCE_SONAR_PROJECT_KEY,
  })
  if (!authorized.success) return null
  const { repositoryId, repository, branch } = authorized.data
  if (repositoryId !== 1506790053 || repository !== 'pavannaveen60-collab/nirikshan-maintenance-lab' ||
      branch !== 'lab' || authorized.data.project !== labProject) return null
  return authorized.data
}

export function coordinates(repository: string) {
  const [owner, repo] = repository.split('/')
  return { owner, repo }
}

export async function resolveTarget(github: Octokit, env = process.env) {
  const target = configuredTarget(env)
  if (!target) throw new Error('target-not-configured')
  const repo = coordinates(target.repository)
  const { data } = await github.rest.repos.get(repo)
  if (data.id !== target.repositoryId || data.full_name !== target.repository || data.archived || data.disabled) {
    throw new Error('target-identity-mismatch')
  }
  const { data: branch } = await github.rest.repos.getBranch({ ...repo, branch: target.branch })
  if (branch.name !== target.branch) throw new Error('branch-mismatch')
  return { ...target, base: sha.parse(branch.commit.sha) }
}

// Effective rules prove branch applicability. The separate detail response proves
// enforcement and bypass policy; GitHub can omit bypass_actors for limited readers.
export async function verifyLabProtection(reader: Octokit, target: Target) {
  const repo = coordinates(target.repository)
  const { data: effective } = await reader.rest.repos.getBranchRules({ ...repo, branch: target.branch })
  const rules = effective.filter(rule => rule.ruleset_id === labRuleset &&
    rule.ruleset_source_type === 'Repository' && rule.ruleset_source === target.repository)
  const review = rules.find(rule => rule.type === 'pull_request')
  const checks = rules.find(rule => rule.type === 'required_status_checks')
  if (!rules.some(rule => rule.type === 'deletion') || !rules.some(rule => rule.type === 'non_fast_forward') ||
      !z.int().positive().safeParse(review?.parameters?.required_approving_review_count).success ||
      checks?.parameters?.strict_required_status_checks_policy !== true ||
      !requiredChecks.every(name => checks.parameters?.required_status_checks?.some(check => check.context === name))) {
    throw new Error('lab-protection-unverified')
  }
  const { data } = await reader.rest.repos.getRepoRuleset({ ...repo, ruleset_id: labRuleset })
  if (data.id !== labRuleset || data.source_type !== 'Repository' || data.source !== target.repository ||
      data.target !== 'branch' || data.enforcement !== 'active' || !Array.isArray(data.bypass_actors) || data.bypass_actors.length) {
    throw new Error('lab-protection-unverified')
  }
  return labRuleset
}

export async function readHead(github: Octokit, target: Target, draft: Draft) {
  const { data } = await github.rest.pulls.get({ ...coordinates(target.repository), pull_number: draft.number })
  if (draft.repositoryId !== target.repositoryId || data.number !== draft.number || data.state !== 'open' ||
    data.head.repo?.id !== target.repositoryId || data.base.repo.id !== target.repositoryId ||
    data.base.ref !== target.branch || data.base.sha !== target.base) throw new Error('pull-request-mismatch')
  return sha.parse(data.head.sha)
}

export async function findDraft(github: Octokit, target: Target, task: string, head: string): Promise<Draft | null> {
  const repo = coordinates(target.repository)
  const branch = `nirikshan/${z.string().regex(/^[a-f0-9]{64}$/).parse(task)}`
  const { data } = await github.rest.pulls.list({ ...repo, state: 'all', head: `${repo.owner}:${branch}`, per_page: 2 })
  if (!data.length) return null
  const [pr] = data
  if (data.length !== 1 || pr.state !== 'open' || !pr.draft || pr.head.repo?.id !== target.repositoryId ||
    pr.base.repo.id !== target.repositoryId || pr.head.ref !== branch || pr.base.ref !== target.branch ||
    pr.base.sha !== target.base || pr.head.sha !== head) throw new Error('draft-conflict')
  return { repositoryId: target.repositoryId, head, number: pr.number }
}

// Use the GitHub App's own gate verdict, not a matching check name from another publisher
// or an overall project dashboard. A check-run ID is not a Sonar analysis ID.
export async function readSonarCheck(github: Octokit, target: Target, draft?: Draft) {
  const ref = draft?.head ?? target.base
  const { data } = await github.rest.checks.listForRef({ ...coordinates(target.repository), ref,
    check_name: 'SonarCloud Code Analysis', filter: 'latest', per_page: 100 })
  if (data.total_count !== data.check_runs.length || data.check_runs.length !== 1) return null
  const [run] = data.check_runs
  if (run.app?.slug !== 'sonarqubecloud' || run.name !== 'SonarCloud Code Analysis' || run.head_sha !== ref ||
      run.status !== 'completed' || !run.details_url || !URL.canParse(run.details_url)) return null
  const url = new URL(run.details_url)
  const query = url.searchParams
  const scope = draft ? 'pullRequest' : 'branch'
  if (url.origin !== 'https://sonarcloud.io' || url.pathname !== '/dashboard' || url.username || url.password ||
      query.has(draft ? 'branch' : 'pullRequest') || query.getAll('id').length !== 1 || query.get('id') !== target.project ||
      query.getAll(scope).length !== 1 || query.get(scope) !== (draft ? String(draft.number) : target.branch)) return null
  if (draft && (draft.repositoryId !== target.repositoryId || !run.pull_requests?.some(pr =>
    pr.number === draft.number && pr.head.sha === ref && pr.head.repo.id === target.repositoryId &&
    pr.base.repo.id === target.repositoryId && pr.base.ref === target.branch && pr.base.sha === target.base))) return null
  const title = run.output.title?.trim() ?? ''
  const gate = run.conclusion === 'success' && /^quality gate passed$/i.test(title) ? 'OK' :
    run.conclusion === 'failure' && /^quality gate failed$/i.test(title) ? 'ERROR' : null
  if (!gate) return null
  return { checkId: run.id, head: ref, project: target.project, repositoryId: target.repositoryId, gate, check: run.conclusion }
}

export async function readAnalysis(github: Octokit, target: Target, draft: Draft) {
  const check = await readSonarCheck(github, target, draft)
  if (!check) return null
  if (check.gate === 'OK') {
    const { data } = await github.rest.checks.listForRef({ ...coordinates(target.repository), ref: draft.head,
      check_name: 'SonarQube', filter: 'latest', per_page: 100 })
    const [companion] = data.check_runs
    if (data.total_count !== 1 || data.check_runs.length !== 1 || companion.name !== 'SonarQube' ||
        companion.head_sha !== draft.head || companion.status !== 'completed' || companion.conclusion !== 'success' ||
        !companion.pull_requests?.some(pr => pr.number === draft.number && pr.head.sha === draft.head &&
          pr.head.repo.id === target.repositoryId && pr.base.repo.id === target.repositoryId &&
          pr.base.ref === target.branch && pr.base.sha === target.base)) return null
  }
  return analysisSchema.parse({ ...check, pr: draft.number })
}
