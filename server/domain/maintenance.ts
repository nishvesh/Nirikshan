import { createHash } from 'node:crypto'
import { z } from 'zod'

export const sha = z.string().regex(/^[0-9a-f]{40}$/)
const key = z.string().regex(/^[\w.:-]{1,200}$/)
export const authorization = z.object({
  repositoryId: z.int().positive(), repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  project: key, branch: z.string().regex(/^[a-zA-Z0-9_-]+$/),
}).refine(t => t.repositoryId !== 1503158069 && t.repository.toLowerCase() !== 'nishvesh/nirikshan' &&
  t.project.toLowerCase() !== 'nishvesh_nirikshan')
export const targetSchema = authorization.safeExtend({ base: sha })
export type Target = z.infer<typeof targetSchema>

export const issueSchema = z.object({
  key, rule: key.optional(), component: z.string().min(1).max(500),
  severity: z.string().max(20).optional(), type: z.string().max(40).optional(),
  line: z.int().positive().optional(),
})
export type Issue = z.infer<typeof issueSchema>

export function identity(...parts: (string | number)[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}

export function risk(issue: Issue, file: string): 'critical' | 'high' | 'medium' | 'low' | 'unknown' {
  if (/secret|credential|\.env|\.github|infra|token/i.test(file)) return 'critical'
  if (/auth|login|password|migration|security|session|payment|policy|permission/i.test(file) ||
    issue.type === 'VULNERABILITY' || issue.type === 'SECURITY_HOTSPOT') return 'high'
  if (!issue.rule || !issue.line || issue.type !== 'CODE_SMELL' ||
    !/^src\/(?:[\w-]+\/)*[\w-]+\.(?:ts|js)$/.test(file)) return 'unknown'
  if (['MINOR', 'INFO'].includes(issue.severity ?? '') && /^(?:typescript|javascript):S1125$/.test(issue.rule)) return 'low'
  return 'medium'
}

export function prioritize(target: Target, observations: Issue[]) {
  const seen = new Map<string, Issue>()
  for (const item of observations) {
    const issue = issueSchema.parse(item) // drop messages, snippets and all other untrusted fields
    if (!issue.component.startsWith(`${target.project}:`)) throw new Error('project-mismatch')
    const previous = seen.get(issue.key)
    if (previous && JSON.stringify(previous) !== JSON.stringify(issue)) throw new Error('inconsistent-observations')
    seen.set(issue.key, issue)
  }
  const rank = { critical: 0, high: 1, medium: 2, unknown: 3, low: 4 }
  return Array.from(seen.values(), issue => {
    const file = issue.component.slice(target.project.length + 1)
    const finding = identity(target.repositoryId, target.project, issue.key)
    const level = risk(issue, file)
    const allowed = target.repositoryId !== 1506790053 || (file === 'src/window.js' && issue.rule === 'javascript:S1125')
    return { finding, task: identity(finding, target.base, 'policy-1'), file, issue, risk: level, eligible: level === 'low' && allowed }
  }).sort((a, b) => rank[a.risk] - rank[b.risk] ||
    Number(b.issue.severity === 'MINOR') - Number(a.issue.severity === 'MINOR') || a.task.localeCompare(b.task))
}
export type Finding = ReturnType<typeof prioritize>[number]

export const candidateSchema = z.object({
  task: z.string().regex(/^[a-f0-9]{64}$/), base: sha, head: sha, session: z.string().regex(/^sess_[a-f0-9]{4,64}$/),
  alias: z.string().regex(/^nir-[a-f0-9]{64}$/), status: z.literal('success'),
})
export type Candidate = z.infer<typeof candidateSchema>
export const draftSchema = z.object({ repositoryId: z.int().positive(), number: z.int().positive(), head: sha })
export type Draft = z.infer<typeof draftSchema>
export const analysisSchema = z.object({
  project: key, repositoryId: z.int().positive(), pr: z.int().positive(), head: sha,
  analysisId: key.optional(), checkId: z.int().positive().optional(), gate: z.enum(['OK', 'ERROR', 'NONE', 'WARN']),
  check: z.enum(['success', 'neutral', 'failure', 'skipped', 'pending']),
}).refine(a => a.analysisId !== undefined || a.checkId !== undefined)
export type Analysis = z.infer<typeof analysisSchema>

export function decision(target: Target, draft: Draft, analysis: Analysis | null, currentHead: string) {
  if (!analysis || !analysisSchema.safeParse(analysis).success || draft.repositoryId !== target.repositoryId || analysis.repositoryId !== target.repositoryId ||
      analysis.project !== target.project || analysis.pr !== draft.number || analysis.head !== draft.head ||
      currentHead !== draft.head) return 'blocked'
  if (analysis.gate === 'ERROR' || analysis.check === 'failure') return 'rejected'
  return analysis.gate === 'OK' && analysis.check === 'success' ? 'human-review' : 'blocked'
}
