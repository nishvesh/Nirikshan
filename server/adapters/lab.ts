import type Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Octokit } from 'octokit'
import { z } from 'zod'
import type { CrewPorts } from '../agents/crew.ts'
import { candidateSchema, sha, type Candidate, type Target } from '../domain/maintenance.ts'
import { coordinates, findDraft, readAnalysis, readHead, readSonarCheck, resolveTarget, verifyLabProtection } from './github.ts'
import { author, labSource, lineRepair, message } from './repair.ts'
import { git, validateLab } from './sandbox.ts'

// The publisher receives a separate restricted GitHub capability. It never supplies Git
// credentials to the model or a repository checkout, and cannot update an existing ref.
async function checkBase(reader: Octokit, target: Target) {
  const current = await resolveTarget(reader)
  if (current.repositoryId !== target.repositoryId || current.repository !== target.repository || current.branch !== target.branch ||
    current.project !== target.project || current.base !== target.base) throw new Error('lab-changed')
  await verifyLabProtection(reader, target)
  const gate = await readSonarCheck(reader, target)
  if (gate?.gate !== 'OK') throw new Error('lab-gate-unverified')
}

async function publish(writer: Octokit, target: Target, root: string, candidate: Candidate) {
  const { task, head, base } = candidateSchema.parse(candidate)
  const branch = `nirikshan/${z.string().regex(/^[a-f0-9]{64}$/).parse(task)}`
  const repo = coordinates(target.repository)
  const gitApi = writer.rest.git
  const { data: parent } = await gitApi.getCommit({ ...repo, commit_sha: base })
  const content = git(root, ['show', `${head}:${labSource}`])
  const { data: tree } = await gitApi.createTree({ ...repo, base_tree: parent.tree.sha,
    tree: [{ path: labSource, mode: '100644', type: 'blob', content }], request: { retries: 0 } })
  if (tree.sha !== git(root, ['show', '-s', '--format=%T', head]).trim()) throw new Error('tree-mismatch')
  const date = new Date(Number(git(root, ['show', '-s', '--format=%ct', head])) * 1000).toISOString()
  const by = { ...author, date }
  const { data: commit } = await gitApi.createCommit({ ...repo, parents: [base], tree: tree.sha, message: `${message}\n`,
    author: by, committer: by, request: { retries: 0 } })
  if (commit.sha !== head) throw new Error('commit-mismatch')
  await gitApi.createRef({ ...repo, ref: `refs/heads/${branch}`, sha: head, request: { retries: 0 } })
  await writer.rest.pulls.create({ ...repo, head: branch, base: target.branch, draft: true, title: message,
    body: 'Tirion candidate. Isolated lab tests passed. Remote gate and human review required.', request: { retries: 0 } })
  return findDraft(writer, target, task, head)
}

// Only the authorized one-shot host supplies both capabilities. No HTTP or flag-only unlock.
export interface LabHost {
  reader: Octokit
  publisher: Octokit
  database: Database.Database
  session: string
  stateDir: string
  inputReviewLimit: number
  model?: 'gpt-6-luna'
  stopped(): boolean
}

export async function labPorts(host: LabHost, target: Target): Promise<Omit<CrewPorts, 'discover'>> {
  const { reader, publisher, database, session, stateDir, inputReviewLimit } = host
  const active = () => { if (host.stopped()) throw new Error('stopped') }
  active()
  await checkBase(reader, target)
  const root = join(stateDir, 'lab', sha.parse(target.base))
  let prepared = false
  function prepareSource() {
    if (prepared) return
    mkdirSync(root, { mode: 0o700, recursive: true })
    git(root, ['init', '--bare', '--template='])
    git(root, ['fetch', '--no-tags', '--depth=1', `https://github.com/${target.repository}.git`, `refs/heads/${target.branch}`])
    if (git(root, ['rev-parse', 'FETCH_HEAD']).trim() !== target.base) throw new Error('base-mismatch')
    prepared = true
  }
  const repair = lineRepair(database, session, target, root, inputReviewLimit, undefined, host.model ?? 'gpt-6.3-astra')
  let validated: string | undefined
  return {
    async tirion(item, alias, recover) {
      active()
      prepareSource()
      return repair(item, alias, recover)
    },
    async validate(item, candidate) {
      active()
      validated = undefined
      if (candidate.base !== target.base) return 'unsafe'
      prepareSource()
      const status = validateLab(root, item, candidate)
      if (status === 'passed') validated = candidate.head
      return status
    },
    async draft(candidate, recover) {
      if (candidate.head !== validated || candidate.base !== target.base) throw new Error('missing-validation')
      const prior = await findDraft(reader, target, candidate.task, candidate.head)
      if (prior || recover) return prior
      await checkBase(reader, target)
      active()
      return publish(publisher, target, root, candidate)
    },
    analysis: draft => readAnalysis(reader, target, draft),
    currentHead: draft => readHead(reader, target, draft),
  }
}
